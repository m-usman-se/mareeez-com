function containsUnsafeKey(value) {
  const pending = [{ value, depth: 0 }];
  let visited = 0;
  while (pending.length) {
    const current = pending.pop();
    if (!current.value || typeof current.value !== 'object') continue;
    if (current.depth > 50 || ++visited > 10000) return true;
    for (const [key, nested] of Object.entries(current.value)) {
      if (key.startsWith('$') || key.includes('.') || ['__proto__', 'prototype', 'constructor'].includes(key)) return true;
      if (nested && typeof nested === 'object') pending.push({ value: nested, depth: current.depth + 1 });
    }
  }
  return false;
}

export function rejectMongoOperators(req, res, next) {
  if (containsUnsafeKey(req.body) || containsUnsafeKey(req.query) || containsUnsafeKey(req.params)) {
    return res.status(400).json({ message: 'Input contains a prohibited key or is too deeply nested.' });
  }
  next();
}

export function validateObjectIdParam(parameter) {
  return (req, res, next, value) => {
    if (typeof value !== 'string' || !/^[a-f\d]{24}$/i.test(value)) {
      return res.status(400).json({ message: `${parameter} must be a valid ID.` });
    }
    next();
  };
}

export function asyncRoute(handler) {
  return (req, res, next) => Promise.resolve(handler(req, res, next)).catch(next);
}
