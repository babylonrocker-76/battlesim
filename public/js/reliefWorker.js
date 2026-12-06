// Worker: calcola una fascia di righe del rilievo della mappa della campagna.
import { generateCampaignMap } from '/shared/campaignMap.js';
import { computeRelief } from './reliefCore.js';

const map = generateCampaignMap();
self.onmessage = e => {
  const { y0, y1 } = e.data;
  const r = computeRelief(map, y0, y1);
  self.postMessage(r, [r.px.buffer, r.wt.buffer]);
};
