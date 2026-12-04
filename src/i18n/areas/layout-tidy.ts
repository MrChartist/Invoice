/** UX-L1: the one-time "Tidy my menu" offer (lazy `TidyMenuCard`) for companies from before the sidebar was tailored. */
import { defineArea } from '../area';

export const tidyT = defineArea(
  {
    title: 'Tidy my menu?',
    desc: 'Show only the screens your business uses. The rest stay under All tools.',
    accept: 'Tidy my menu',
    later: 'No, keep everything',
  } as const,
  {
    title: 'मेन्यू छोटा करें?',
    desc: 'सिर्फ़ आपके कारोबार की स्क्रीन दिखाएँ। बाकी “सभी टूल” में रहेंगी।',
    accept: 'मेन्यू छोटा करें',
    later: 'नहीं, सब रहने दें',
  },
);
