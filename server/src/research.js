import mongoose from 'mongoose';
import rateLimit from 'express-rate-limit';
import { asyncRoute } from './middleware/sanitize.js';

const choices = {
  role: ['Clinic owner','Doctor','Reception or admin','Other clinic staff'],
  size: ['1 doctor','2–3 doctors','4+ doctors'],
  current: ['Paper registers','Excel or Sheets','Clinic software','A mix of methods'],
  issue: ['Token queue','Finding old visits','PHC registers','Fees and reports','None of these'],
  priority: ['Queue screen','Prescription scans','Register exports','Daily accounts','None'],
  budget: ['Would not pay','Under PKR 2,500','PKR 2,500–4,999','PKR 5,000–7,499','PKR 7,500+','Unsure'],
  trial: ['Yes','Maybe','No']
};
const fields = Object.keys(choices);
const Answer = mongoose.model('ResearchAnswer', new mongoose.Schema({
  ...Object.fromEntries(fields.map(k => [k, { type: String, required: true, enum: choices[k] }])),
  version: String, source: String, creative: String,
  createdAt: { type: Date, default: Date.now, expires: 90 * 86400 }
}));
const Signup = mongoose.model('UpdateSignup', new mongoose.Schema({
  email: { type: String, unique: true }, consent: String,
  createdAt: { type: Date, default: Date.now, expires: 90 * 86400 }
}));
export function registerResearch(app, requireSuperAdmin) {
  const limit = rateLimit({ windowMs: 3600000, limit: 30, standardHeaders: true, legacyHeaders: false });
  app.post('/api/research/:type', limit, asyncRoute(async (req, res) => {
    const b = req.body;
    if (!req.is('application/json') || b?.consent !== true || b.website !== '') return res.sendStatus(400);
    if (req.params.type === 'signup') {
      if (typeof b.email !== 'string' || b.email.length > 254 || !/^[a-z0-9._%+-]+@[a-z0-9.-]+\.[a-z]{2,}$/i.test(b.email)) return res.sendStatus(400);
      const email = b.email.toLowerCase();
      try {
        await Signup.updateOne({ email }, { $setOnInsert: { email, consent: 'Clinic updates v1 • pending confirmation' } }, { upsert: true });
      } catch (err) { if (err.code !== 11000) throw err; }
    } else if (req.params.type === 'survey') {
      if (!fields.every(k => choices[k].includes(b[k]))) return res.sendStatus(400);
      const source = ['facebook','instagram','whatsapp','email'].includes(b.source) ? b.source : 'direct';
      const creative = ['queue','records','registers','invite'].includes(b.creative) ? b.creative : 'other';
      await Answer.create({ ...Object.fromEntries(fields.map(k => [k,b[k]])), version: 'v1', source, creative });
    } else return res.sendStatus(404);
    res.sendStatus(201);
  }));
  app.get('/api/super-admin/research', requireSuperAdmin, asyncRoute(async (_req, res) => {
    const totals = await Promise.all([...fields,'source','creative'].map(async key => [key,
      await Answer.aggregate([{ $group: { _id: '$' + key, count: { $sum: 1 } } }, { $sort: { count: -1 } }])
    ]));
    res.json({ responses: totals[0][1].reduce((n,row) => n + row.count,0),
      signups: await Signup.countDocuments(), totals: Object.fromEntries(totals) });
  }));
}
