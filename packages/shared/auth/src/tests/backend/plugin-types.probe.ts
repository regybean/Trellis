// See ../../../docs/adr/0004-initauth-takes-a-plugin-list.md
import { oneTimeToken } from 'better-auth/plugins/one-time-token';

import { initAuth } from '../../init-auth';

const BASE_URL = 'https://type-probe.invalid';

export function probeDefaultInstance() {
  return initAuth({ baseUrl: BASE_URL });
}

export function probePluginInstance() {
  return initAuth({ baseUrl: BASE_URL, plugins: [oneTimeToken()] });
}

type Assert<T extends true> = T;

type Has<T, TKey extends PropertyKey> = TKey extends keyof T ? true : false;

type Lacks<T, TKey extends PropertyKey> =
  Has<T, TKey> extends true ? false : true;

type DefaultApi = ReturnType<typeof probeDefaultInstance>['api'];
type DefaultSession = ReturnType<
  typeof probeDefaultInstance
>['$Infer']['Session'];
type PluginApi = ReturnType<typeof probePluginInstance>['api'];

export type PluginSeamGuarantees = [
  Assert<Has<DefaultApi, 'signUpEmail'>>,
  Assert<Has<DefaultApi, 'listUsers'>>,
  Assert<Has<DefaultSession, 'session'>>,
  Assert<Has<DefaultSession, 'user'>>,
  Assert<Has<PluginApi, 'generateOneTimeToken'>>,
  Assert<Lacks<DefaultApi, 'generateOneTimeToken'>>,
];
