import type { Language } from '../locales';
import type { Translation } from '../translate';
import { de } from './de';
import { en } from './en';
import { es } from './es';
import { fr } from './fr';
import { it } from './it';

export const CATALOGS: Record<Language, Translation> = { en, fr, es, de, it };
