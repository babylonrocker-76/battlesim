// Worker: calcola una fascia di righe del rilievo della mappa della campagna.
import { generateCampaignMap } from '/shared/campaignMap.js';
import { computeRelief } from './reliefCore.js';

self.onmessage = e => {
  const { y0, y1, theatre } = e.data;
  const r = computeRelief(generateCampaignMap(theatre), y0, y1);
  self.postMessage(r, [r.px.buffer, r.wt.buffer]);
};
