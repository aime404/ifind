import i18n from 'i18next';
import { initReactI18next } from 'react-i18next';
import LanguageDetector from 'i18next-browser-languagedetector';

import en from './en.json';
import fr from './fr.json';
import rw from './rw.json';

const resources = {
  en: { translation: en },
  fr: { translation: fr },
  rw: { translation: rw },
};

i18n
  .use(LanguageDetector)
  .use(initReactI18next)
  .init({
    resources,
    fallbackLng: 'en',
    supportedLngs: ['en', 'fr', 'rw'],
    detection: {
      order: ['localStorage', 'navigator'],
      lookupLocalStorage: 'ifind_language',
      caches: ['localStorage'],
    },
    interpolation: {
      escapeValue: false,
    },
  });

export default i18n;
