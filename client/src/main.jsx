import React from 'react';
import { createRoot } from 'react-dom/client';
import App from './App.jsx';
import { Guard } from './ClinicTools.jsx';
import './styles.css';

createRoot(document.getElementById('root')).render(
  <React.StrictMode>
    <Guard><App /></Guard>
  </React.StrictMode>,
);
