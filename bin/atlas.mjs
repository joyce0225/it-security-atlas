#!/usr/bin/env node
import { runCli } from '../cli/main.mjs';

runCli(process.argv.slice(2)).catch(err => {
  console.error(`atlas error: ${err.message}`);
  process.exit(1);
});
