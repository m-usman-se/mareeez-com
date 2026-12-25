import { ModalSurface } from './ModalSurface.jsx';
import { useState } from 'react';
import { ArrowDownToLine, ArrowRight, FileBarChart2, Printer, ShieldCheck, X } from 'lucide-react';
import { hasPermission } from './formatters.js';
import { configs } from './records.js';
import { reportCards } from './reportDefinitions.js';
import { localDateString } from './clinicUtils.js';

function Reports({ busy, permissions, onDownload, onPrint }) {
  const [selected, setSelected] = useState(null);
  const [reportType, setReportType] = useState('');
  const [startDate, setStartDate] = useState('');
  const [endDate, setEndDate] = useState('');
  const [category, setCategory] = useState('');
  const [patientName, setPatientName] = useState('');
  const [formError, setFormError] = useState('');
  const [printData, setPrintData] = useState(null);
  const visibleCards = reportCards.filter((card) => hasPermission(permissions, card.permission));
  const customRange = reportType.endsWith('-custom');
  const params = {
    ...(startDate && endDate ? { startDate, endDate } : {}),
    ...(category ? { category } : {}),
    ...(patientName.trim() ? { patientName: patientName.trim() } : {}),
  };
  const supportsDateRange =
    reportType === 'stock-in' ||
    reportType.startsWith('appointments-') ||
    reportType.startsWith('earnings-') ||
    reportType.startsWith('expenses-') ||
    reportType === 'patient-visits';
  const reportOptions =
    selected?.options.filter(
      ([value]) => value !== 'patient-visits' || hasPermission(permissions, 'patients'),
    ) || [];

  function chooseReport(card) {
    setSelected(card);
    setReportType(card.options[0][0]);
    setStartDate('');
    setEndDate('');
    setCategory('');
    setPatientName('');
    setFormError('');
    setPrintData(null);
  }

  function setPreset(preset) {
    const today = new Date();
    const from = new Date(today);
    const to = new Date(today);
    if (preset === 'week') from.setDate(today.getDate() - ((today.getDay() + 6) % 7));
    if (preset === 'month') from.setDate(1);
    if (preset === 'year') from.setMonth(0, 1);
    setStartDate(localDateString(from));
    setEndDate(localDateString(to));
    setFormError('');
  }

  function validateRange() {
    if (Boolean(startDate) !== Boolean(endDate)) {
      setFormError('Choose both a From Date and a To Date, or clear both dates.');
      return false;
    }
    if (customRange && (!startDate || !endDate)) {
      setFormError('Choose both a From Date and a To Date.');
      return false;
    }
    if (startDate && endDate && startDate > endDate) {
      setFormError('From Date must be on or before To Date.');
      return false;
    }
    setFormError('');
    return true;
  }

  async function printReport() {
    if (!validateRange()) return;
    try {
      const data = await onPrint(reportType, params);
      setPrintData(data);
      window.setTimeout(() => window.print(), 0);
    } catch (error) {
      setFormError(error.response?.data?.message || 'Unable to prepare the print summary.');
    }
  }

  return (
    <div className="reports-page">
      <div className="page-heading">
        <div>
          <div className="eyebrow">CLINIC INSIGHTS</div>
          <h1>Reports & exports</h1>
          <p>Configure a report, date range, and export format.</p>
        </div>
        <div className="excel-tag">
          <FileBarChart2 size={17} /> XLSX EXPORTS
        </div>
      </div>
      <div className="report-cards">
        {visibleCards.map((card, index) => (
          <button className="report-card report-card-launch" key={card.id} onClick={() => chooseReport(card)}>
            <span className={`report-icon report-icon-${index}`}>
              <FileBarChart2 size={18} />
            </span>
            <span className="report-card-copy">
              <b>{card.title}</b>
              <span>{card.description}</span>
            </span>
            <ArrowRight size={17} className="report-open-icon" />
          </button>
        ))}
      </div>
      <div className="report-note">
        <ShieldCheck size={17} />
        <span>
          <b>Always current.</b> Each export is generated from your clinic’s latest saved records at download
          time.
        </span>
      </div>
      {selected && (
        <div
          className="modal-backdrop"
          onMouseDown={(event) => {
            if (event.target === event.currentTarget) setSelected(null);
          }}
        >
          <ModalSurface
            className="record-modal report-config-modal"
            role="dialog"
            aria-modal="true"
            aria-labelledby="report-config-title"
          >
            <div className="modal-header">
              <div>
                <div className="eyebrow">CONFIGURE & EXPORT</div>
                <h2 id="report-config-title">{selected.title}</h2>
              </div>
              <button className="icon-button" onClick={() => setSelected(null)} aria-label="Close">
                <X size={19} />
              </button>
            </div>
            <div className="modal-fields report-config-fields">
              <label className="field-control full-width">
                Report type
                <select
                  value={reportType}
                  onChange={(event) => {
                    setReportType(event.target.value);
                    setFormError('');
                    setPrintData(null);
                  }}
                >
                  {reportOptions.map(([value, label]) => (
                    <option value={value} key={value}>
                      {label}
                    </option>
                  ))}
                </select>
              </label>
              {selected.id === 'expenses' && (
                <label className="field-control full-width">
                  Category filter
                  <select value={category} onChange={(event) => setCategory(event.target.value)}>
                    <option value="">All categories</option>
                    {configs.expenses.fields
                      .find(([key]) => key === 'category')[4]
                      .map((item) => (
                        <option key={item}>{item}</option>
                      ))}
                  </select>
                </label>
              )}
              {reportType === 'patient-visits' && (
                <label className="field-control full-width">
                  Patient name (optional)
                  <input
                    value={patientName}
                    onChange={(event) => setPatientName(event.target.value)}
                    placeholder="Filter visit history by patient"
                  />
                </label>
              )}
              {supportsDateRange && (
                <>
                  <div className="full-width">
                    <span className="report-field-label">Quick presets</span>
                    <div className="report-presets">
                      <button type="button" onClick={() => setPreset('today')}>
                        Today
                      </button>
                      <button type="button" onClick={() => setPreset('week')}>
                        This Week
                      </button>
                      <button type="button" onClick={() => setPreset('month')}>
                        This Month
                      </button>
                      <button type="button" onClick={() => setPreset('year')}>
                        This Year
                      </button>
                    </div>
                  </div>
                  <label className="field-control">
                    From Date
                    <input
                      type="date"
                      value={startDate}
                      onChange={(event) => {
                        setStartDate(event.target.value);
                        setFormError('');
                      }}
                    />
                  </label>
                  <label className="field-control">
                    To Date
                    <input
                      type="date"
                      value={endDate}
                      onChange={(event) => {
                        setEndDate(event.target.value);
                        setFormError('');
                      }}
                    />
                  </label>
                </>
              )}
              {formError && (
                <div className="form-error full-width" role="alert">
                  {formError}
                </div>
              )}
            </div>
            <div className="modal-footer">
              <button className="secondary-button" onClick={() => setSelected(null)}>
                Cancel
              </button>
              <button className="secondary-button report-print-button" disabled={!!busy} onClick={printReport}>
                <Printer size={15} />
                Print Summary
              </button>
              <button
                className="primary-button"
                disabled={!!busy}
                onClick={() => {
                  if (validateRange()) onDownload(reportType, params);
                }}
              >
                {busy === reportType ? <span className="mini-spinner" /> : <ArrowDownToLine size={15} />}Export
                Excel (.xlsx)
              </button>
            </div>
          </ModalSurface>
        </div>
      )}
      {printData && (
        <div className="report-print-sheet">
          <h1>{selected?.title || 'Clinic report'}</h1>
          <p>
            {reportType.replaceAll('-', ' ')} · {printData.period || 'All available records'}
          </p>
          <table>
            <thead>
              <tr>
                {(printData.rows[0] ? Object.keys(printData.rows[0]) : ['Result']).map((column) => (
                  <th key={column}>{column}</th>
                ))}
              </tr>
            </thead>
            <tbody>
              {printData.rows.length ? (
                printData.rows.map((row, index) => (
                  <tr key={index}>
                    {Object.values(row).map((value, cellIndex) => (
                      <td key={cellIndex}>{value ?? ''}</td>
                    ))}
                  </tr>
                ))
              ) : (
                <tr>
                  <td>No records for this report period</td>
                </tr>
              )}
            </tbody>
          </table>
        </div>
      )}
    </div>
  );
}

export { Reports };
