import { ModalSurface } from './ModalSurface.jsx';
import { useEffect, useState } from 'react';
import { Activity, X } from 'lucide-react';
import api from './api.js';
import { Status } from './cells.jsx';

function StockHistoryModal({ onClose }) {
  const [transactions, setTransactions] = useState([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  useEffect(() => {
    const controller = new AbortController();
    api
      .get('/stock/transactions', { signal: controller.signal })
      .then(({ data }) => {
        if (!Array.isArray(data)) throw new Error('The server returned an invalid stock movement list.');
        setTransactions(data);
      })
      .catch((requestError) => {
        if (controller.signal.aborted || requestError.code === 'ERR_CANCELED') return;
        setError(
          requestError.response?.data?.message || requestError.message || 'Could not load stock movements.',
        );
      })
      .finally(() => {
        if (!controller.signal.aborted) setLoading(false);
      });
    return () => controller.abort();
  }, []);
  return (
    <div
      className="modal-backdrop"
      onMouseDown={(event) => {
        if (event.target === event.currentTarget) onClose();
      }}
    >
      <ModalSurface
        className="record-modal stock-history-modal"
        role="dialog"
        aria-modal="true"
        aria-labelledby="stock-history-title"
      >
        <div className="modal-header">
          <div>
            <div className="eyebrow">INVENTORY AUDIT</div>
            <h2 id="stock-history-title">Stock movement history</h2>
            <p>Receipts and issues, including batch and expiry details.</p>
          </div>
          <button className="icon-button" onClick={onClose} aria-label="Close">
            <X size={19} />
          </button>
        </div>
        {error && (
          <div className="form-error" role="alert">
            {error}
          </div>
        )}
        {loading ? (
          <div className="analytics-loading">
            <Activity size={18} /> Loading stock movements…
          </div>
        ) : transactions.length ? (
          <div className="table-scroll stock-history-scroll">
            <table>
              <thead>
                <tr>
                  <th>Date</th>
                  <th>Movement</th>
                  <th>Item</th>
                  <th>Quantity</th>
                  <th>Batch / Expiry</th>
                  <th>Patient / Reference</th>
                </tr>
              </thead>
              <tbody>
                {transactions.map((transaction) => (
                  <tr key={transaction._id}>
                    <td>{new Date(transaction.receivedAt).toLocaleString()}</td>
                    <td>
                      <Status value={transaction.transactionType === 'in' ? 'Received' : 'Issued'} />
                    </td>
                    <td>
                      {transaction.itemName} · {transaction.itemCode}
                    </td>
                    <td>{transaction.quantity}</td>
                    <td>
                      {[
                        transaction.batchNumber,
                        transaction.expiryDate
                          ? `Exp ${new Date(transaction.expiryDate).toLocaleDateString()}`
                          : '',
                      ]
                        .filter(Boolean)
                        .join(' · ') || '—'}
                    </td>
                    <td>{transaction.patientName || '—'}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        ) : (
          <div className="empty-state">
            <b>No stock movements yet</b>
            <span>Received and dispensed stock will appear here.</span>
          </div>
        )}
        <div className="modal-footer">
          <button type="button" className="secondary-button" onClick={onClose}>
            Close
          </button>
        </div>
      </ModalSurface>
    </div>
  );
}

export { StockHistoryModal };
