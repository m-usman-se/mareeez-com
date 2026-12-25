const rupees = new Intl.NumberFormat('en-PK', { maximumFractionDigits: 0 });
export const cash = (value) => `Rs. ${rupees.format(Number(value) || 0)}`;
export const hasPermission = (permissions, permission) =>
  Array.isArray(permissions) && permissions.includes(permission);
