import React from 'react';
import { createRoot } from 'react-dom/client';
import SessionBoundary from './SessionBoundary.jsx';
import { BrowserRouter } from 'react-router-dom';
import { Guard } from './ClinicTools.jsx';
import './styles.css';
import './workspace.css';

createRoot(document.getElementById('root')).render(
  <React.StrictMode>
    <Guard>
      <BrowserRouter future={{ v7_relativeSplatPath: true }}>
        <SessionBoundary />
      </BrowserRouter>
    </Guard>
  </React.StrictMode>,
);
