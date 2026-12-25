import { deferred } from './ClinicTools.jsx';

const FinancialCharts = deferred(() => import('./FinancialCharts.jsx'));

const PHCRegistersPage = deferred(() =>
  import('./PHCRegistersPage.jsx').then((m) => ({ default: m.PHCRegistersPage })),
);

const loadRx = () => import('./PrescriptionWorkflow.jsx');

const PatientsSlipsSection = deferred(() => loadRx().then((m) => ({ default: m.PatientsSlipsSection })));

const PrescriptionWorkflowModal = deferred(() =>
  loadRx().then((m) => ({ default: m.PrescriptionWorkflowModal })),
);

const SlipPreviewModal = deferred(() => loadRx().then((m) => ({ default: m.SlipPreviewModal })));

export { FinancialCharts, PHCRegistersPage, PatientsSlipsSection, PrescriptionWorkflowModal, SlipPreviewModal };
