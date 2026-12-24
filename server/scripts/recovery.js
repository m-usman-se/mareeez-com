import 'dotenv/config';
import mongoose from 'mongoose';
import { readFile, writeFile } from 'node:fs/promises';
import { pack, unpack, readSnapshot, restore } from '../src/recovery.js';

const [cmd, file, day] = process.argv.slice(2);
let client;
try {
  if (!file || !['export','restore','verify'].includes(cmd)) throw Error('usage');
  if (cmd !== 'verify') {
    const uri = cmd === 'restore' ? process.env.RESTORE_URI : process.env.MONGODB_URI;
    if (!uri) throw Error('missing URI');
    client = await new mongoose.mongo.MongoClient(uri).connect();
  }
  if (cmd === 'export') {
    const data = day ? await readSnapshot(client.db(), day) : await pack(client.db());
    await unpack(data);
    await writeFile(file, data, { flag: 'wx', mode: 0o600 });
  } else if (cmd === 'restore') await restore(client.db(), await readFile(file));
  else await unpack(await readFile(file));
  console.log(cmd, 'verified');
} catch (e) {
  console.error('Recovery operation failed. Check keys, URI, file, size and empty target.', e.name, e.code || '');
  process.exitCode = 1;
} finally { await client?.close(); }
