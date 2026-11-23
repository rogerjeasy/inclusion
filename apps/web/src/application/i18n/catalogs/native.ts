// Copy used only by the Android and iOS apps (catalogs/*Android.ts and *Ios.ts). It belongs to the
// source catalogs (AGENTS.md §5) and nativeCatalogs.test.ts generates the native string files from
// it, but the web never shows it, so it is kept out of the web runtime catalogs and the web bundle.
import type { Language } from '../locales';
import type { DeepPartial } from '../translate';
import { de } from './de';
import { deAndroid } from './deAndroid';
import { deHearthIos } from './deHearthIos';
import { deIos } from './deIos';
import { deIosPhoto } from './deIosPhoto';
import { en } from './en';
import { enAndroid } from './enAndroid';
import { enHearthIos } from './enHearthIos';
import { enIos } from './enIos';
import { enIosPhoto } from './enIosPhoto';
import { es } from './es';
import { esAndroid } from './esAndroid';
import { esHearthIos } from './esHearthIos';
import { esIos } from './esIos';
import { esIosPhoto } from './esIosPhoto';
import { fr } from './fr';
import { frAndroid } from './frAndroid';
import { frHearthIos } from './frHearthIos';
import { frIos } from './frIos';
import { frIosPhoto } from './frIosPhoto';
import { it } from './it';
import { itAndroid } from './itAndroid';
import { itHearthIos } from './itHearthIos';
import { itIos } from './itIos';
import { itIosPhoto } from './itIosPhoto';

/** The English source for every platform: the web catalog plus the native-only copy. */
export const enNative = { ...en, ...enAndroid, ...enIos, ...enIosPhoto };
export const enNative = { ...en, ...enAndroid, ...enIos, ...enHearthIos };

export type NativeCatalog = typeof enNative;
/** A translation of the native catalog: any subset of its keys; missing keys fall back to English. */
export type NativeTranslation = DeepPartial<NativeCatalog>;

export const NATIVE_CATALOGS: Readonly<Record<Language, NativeTranslation>> = {
  en: enNative,
  fr: { ...fr, ...frAndroid, ...frIos, ...frIosPhoto },
  es: { ...es, ...esAndroid, ...esIos, ...esIosPhoto },
  de: { ...de, ...deAndroid, ...deIos, ...deIosPhoto },
  it: { ...it, ...itAndroid, ...itIos, ...itIosPhoto },
  fr: { ...fr, ...frAndroid, ...frIos, ...frHearthIos },
  es: { ...es, ...esAndroid, ...esIos, ...esHearthIos },
  de: { ...de, ...deAndroid, ...deIos, ...deHearthIos },
  it: { ...it, ...itAndroid, ...itIos, ...itHearthIos },
};
