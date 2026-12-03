import type { Family, Form, FormContext } from '../types.ts';
import { artDeco } from './art-deco.ts';
import { futuristic } from './futuristic.ts';
import { gothic } from './gothic.ts';
import { industrial } from './industrial.ts';
import { storybookCottage } from './storybook-cottage.ts';

const composers: Record<Family, (ctx: FormContext) => Form> = {
  'art-deco': artDeco,
  futuristic,
  gothic,
  'storybook-cottage': storybookCottage,
  industrial,
};

export function composeForm(family: Family, ctx: FormContext): Form {
  return composers[family](ctx);
}
