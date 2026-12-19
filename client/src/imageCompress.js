/**
 * Client-side image compression for handwritten prescription slip photos.
 * Resizes high-resolution phone/scanner images to <= 1600px and encodes JPEG (0.82)
 * when doing so reduces file size. Non-image files (e.g. PDFs) pass through unchanged.
 */
export async function compressSlipImage(file) {
  if (!file || !file.type?.startsWith('image/') || file.type === 'image/svg+xml') {
    return {
      file,
      originalSize: file?.size || 0,
      compressedSize: file?.size || 0,
      wasCompressed: false,
    };
  }

  try {
    const image = await loadImage(file);
    const maxDimension = 1600;
    const width = image.naturalWidth || image.width;
    const height = image.naturalHeight || image.height;
    if (!width || !height) {
      return { file, originalSize: file.size, compressedSize: file.size, wasCompressed: false };
    }

    const scale = Math.min(1, maxDimension / Math.max(width, height));
    const targetWidth = Math.max(1, Math.round(width * scale));
    const targetHeight = Math.max(1, Math.round(height * scale));

    const canvas = document.createElement('canvas');
    canvas.width = targetWidth;
    canvas.height = targetHeight;
    const context = canvas.getContext('2d');
    if (!context) {
      return { file, originalSize: file.size, compressedSize: file.size, wasCompressed: false };
    }
    context.fillStyle = '#FFFFFF';
    context.fillRect(0, 0, targetWidth, targetHeight);
    context.drawImage(image, 0, 0, targetWidth, targetHeight);

    const blob = await new Promise((resolve) => canvas.toBlob(resolve, 'image/jpeg', 0.82));
    if (!blob || blob.size >= file.size) {
      return { file, originalSize: file.size, compressedSize: file.size, wasCompressed: false };
    }

    const baseName = file.name.replace(/\.[^.]+$/, '') || 'prescription-slip';
    const compressedFile = new File([blob], `${baseName}.jpg`, {
      type: 'image/jpeg',
      lastModified: Date.now(),
    });
    return {
      file: compressedFile,
      originalSize: file.size,
      compressedSize: compressedFile.size,
      wasCompressed: true,
    };
  } catch {
    return { file, originalSize: file.size, compressedSize: file.size, wasCompressed: false };
  }
}

function loadImage(file) {
  return new Promise((resolve, reject) => {
    const url = URL.createObjectURL(file);
    const img = new Image();
    img.onload = () => {
      URL.revokeObjectURL(url);
      resolve(img);
    };
    img.onerror = (error) => {
      URL.revokeObjectURL(url);
      reject(error);
    };
    img.src = url;
  });
}

export function formatBytes(bytes) {
  if (!bytes) return '0 B';
  if (bytes < 1024) return `${bytes} B`;
  if (bytes < 1024 * 1024) return `${Math.round(bytes / 1024)} KB`;
  return `${(bytes / (1024 * 1024)).toFixed(1)} MB`;
}
