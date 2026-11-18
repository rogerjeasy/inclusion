// Shares the active Remote Config settings (OPS-05) and re-renders when new values activate.
import { createContext, useContext, useEffect, useState, type ReactNode } from 'react';
import { DEFAULT_SETTINGS, type ConfigPort, type Feature, type RemoteSettings } from './settings';

interface ConfigValue {
  readonly settings: RemoteSettings;
  readonly appVersion: string;
}

const ConfigContext = createContext<ConfigValue>({
  settings: DEFAULT_SETTINGS,
  appVersion: '0.0.0',
});

export function ConfigProvider({ config, children }: { config: ConfigPort; children: ReactNode }) {
  const [settings, setSettings] = useState(() => config.settings());
  useEffect(() => {
    setSettings(config.settings());
    return config.subscribe(() => setSettings(config.settings()));
  }, [config]);
  return (
    <ConfigContext.Provider value={{ settings, appVersion: config.appVersion }}>
      {children}
    </ConfigContext.Provider>
  );
}

export function useSettings(): RemoteSettings {
  return useContext(ConfigContext).settings;
}

export function useAppVersion(): string {
  return useContext(ConfigContext).appVersion;
}

/** Whether a feature's kill switch is on (true) or off ("This is turned off for now"). */
export function useFeature(feature: Feature): boolean {
  return useContext(ConfigContext).settings.features[feature];
}
