import {defineConfig} from '@playwright/test';
export default defineConfig({testDir:'tests',testMatch:'*.spec.ts',timeout:240000,expect:{timeout:15000},fullyParallel:false,workers:1,reporter:[['list'],['json',{outputFile:process.env.PW_REPORT??'docs/browser-results.json'}]],projects:[{name:'chromium',use:{browserName:'chromium'}},{name:'webkit',use:{browserName:'webkit'}}]});
