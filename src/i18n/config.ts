import rmgRuntime from '@railmapgen/rmg-runtime';
import enTranslation from './translations/en.json';
import zhHansTranslation from './translations/zh-Hans.json';
import zhHantTranslation from './translations/zh-Hant.json';
import jaTranslation from './translations/ja.json';
import koTranslation from './translations/ko.json';
import frTranslation from './translations/fr.json';
import esTranslation from './translations/es.json';
import ruTranslation from './translations/ru.json';
import { defaultTranslation } from '@railmapgen/rmg-translate';

const i18n = new rmgRuntime.I18nBuilder()
    .withAppName('Palette')
    .withLng(rmgRuntime.getLanguage())
    .withDefaultResource(defaultTranslation)
    .withResource('en', enTranslation)
    .withResource('zh-Hans', zhHansTranslation)
    .withResource('zh-Hant', zhHantTranslation)
    .withResource('ja', jaTranslation)
    .withResource('ko', koTranslation)
    .withResource('fr', frTranslation)
    .withResource('es', esTranslation)
    .withResource('ru', ruTranslation)
    .build();

export default i18n;
