const reportCards = [
  {
    id: 'inventory',
    title: 'Inventory Report',
    description: 'Stock levels, receipts, and expiry alerts',
    permission: 'inventory',
    options: [
      ['inventory', 'Current inventory'],
      ['stock-in', 'Stock-in history'],
      ['low-stock', 'Low-stock items'],
      ['expiry', 'Expired & near-expiry'],
    ],
  },
  {
    id: 'appointments',
    title: 'Appointments & Visits Report',
    description: 'Daily, weekly, monthly, or patient-wise visits',
    permission: 'appointments',
    options: [
      ['appointments-daily', 'Daily'],
      ['appointments-weekly', 'Weekly'],
      ['appointments-monthly', 'Monthly'],
      ['appointments-custom', 'Custom date range'],
      ['patient-visits', 'Patient-wise visit history'],
    ],
  },
  {
    id: 'earnings',
    title: 'Earnings / Income Report',
    description: 'Income totals across any reporting period',
    permission: 'earnings',
    options: [
      ['earnings-daily', 'Daily'],
      ['earnings-weekly', 'Weekly'],
      ['earnings-monthly', 'Monthly'],
      ['earnings-yearly', 'Yearly'],
      ['earnings-custom', 'Custom date range'],
    ],
  },
  {
    id: 'expenses',
    title: 'Expenses Report',
    description: 'Expense totals with optional category filter',
    permission: 'expenses',
    options: [
      ['expenses-daily', 'Daily'],
      ['expenses-weekly', 'Weekly'],
      ['expenses-monthly', 'Monthly'],
      ['expenses-yearly', 'Yearly'],
      ['expenses-custom', 'Custom date range'],
    ],
  },
];

export { reportCards };
