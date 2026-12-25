export const cash = (value) => `Rs. ${new Intl.NumberFormat('en-PK', { maximumFractionDigits: 0 }).format(Number(value) || 0)}`;
export const hasPermission = (permissions, permission) => Array.isArray(permissions) && permissions.includes(permission);
