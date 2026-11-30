import React, { useEffect, useMemo, useRef, useState } from 'react';
import {
  Activity,
  AlertCircle,
  ChevronDown,
  ChevronUp,
  Copy,
  Download,
  Loader2,
  Plug,
  PlugZap,
  RotateCcw,
  Save,
  ShieldCheck,
  Upload,
} from 'lucide-react';
import { useI18n } from '../../i18n/I18nContext';
import type { Locale } from '../../i18n/types';
import type {
  BridgeMode,
  BridgeSettings,
  CheckpointStrategy,
  ExportedDeckConfig,
  SceneCheckpoint,
  WsConnectionState,
} from '../../types';
import { parseAndValidateConfigJson } from '../../utils/configBackup';
import { CustomSelect, type CustomSelectOption } from '../ui/CustomSelect';

interface BridgeViewProps {
  bridgeMode: BridgeMode;
  wsState: WsConnectionState;
  lastError: string | null;
  lastPingMs: number | null;
  isPinging: boolean;
  isConnecting: boolean;
  bridgeSettings: BridgeSettings;
  checkpoints: SceneCheckpoint[];
  customMacroCount: number;
  dryRun: boolean;
  onBridgeModeChange: (mode: BridgeMode) => void;
  onConnectWs: (url: string) => void;
  onDisconnectWs: () => void;
  onPing: () => void;
  onSaveBridgeSettings: (next: BridgeSettings, showToast?: boolean) => void;
  onExportConfig: () => void;
  onRequestImportConfig: (config: ExportedDeckConfig) => void;
  onImportError: (message: string) => void;
  onRequestResetAll: () => void;
  onCopyProtocol: (text: string) => void;
}

const PROTOCOL_REFERENCE_BY_LOCALE: Record<Locale, string> = {
  uk: `// Запит (Client -> bridge_server.py)
{ "id": "req_01", "action": "run_kit" | "run_macro" | "set_scope" | "preview_2x2" | "rollback" | "ping", "payload": { ... } }

// Відповідь (bridge_server.py -> Client)
{ "id": "req_01", "ok": true, "result": { ... } }
{ "id": "req_01", "ok": false, "error": "Traceback / опис помилки" }`,
  en: `// Request (Client -> bridge_server.py)
{ "id": "req_01", "action": "run_kit" | "run_macro" | "set_scope" | "preview_2x2" | "rollback" | "ping", "payload": { ... } }

// Response (bridge_server.py -> Client)
{ "id": "req_01", "ok": true, "result": { ... } }
{ "id": "req_01", "ok": false, "error": "Traceback / error details" }`,
};

interface ToggleSwitchRowProps {
  label: string;
  description?: string;
  checked: boolean;
  onChange: (next: boolean) => void;
}

const ToggleSwitchRow: React.FC<ToggleSwitchRowProps> = ({
  label,
  description,
  checked,
  onChange,
}) => (
  <button
    type="button"
    role="switch"
    aria-checked={checked}
    onClick={() => onChange(!checked)}
    className="w-full flex items-center justify-between gap-3 py-1.5 text-left group cursor-pointer focus-visible:outline-none"
  >
    <div className="min-w-0">
      <div className="text-xs font-medium text-[#DCE2EE] group-hover:text-white transition-colors">
        {label}
      </div>
      {description && (
        <div className="text-[11px] text-[#7E899E] leading-snug mt-0.5">
          {description}
        </div>
      )}
    </div>
    <span
      className={`relative inline-flex w-8 h-4.5 items-center rounded-full shrink-0 transition-colors ${
        checked ? 'bg-[#F5792A]' : 'bg-[#2A3142]'
      }`}
    >
      <span
        className={`inline-block w-3.5 h-3.5 rounded-full bg-white shadow-sm transform transition-transform duration-150 ${
          checked ? 'translate-x-4' : 'translate-x-0.5'
        }`}
      />
    </span>
  </button>
);

export const BridgeView: React.FC<BridgeViewProps> = ({
  bridgeMode,
  wsState,
  lastError,
  lastPingMs,
  isPinging,
  isConnecting,
  bridgeSettings,
  checkpoints,
  customMacroCount,
  dryRun,
  onBridgeModeChange,
  onConnectWs,
  onDisconnectWs,
  onPing,
  onSaveBridgeSettings,
  onExportConfig,
  onRequestImportConfig,
  onImportError,
  onRequestResetAll,
  onCopyProtocol,
}) => {
  const { locale, setLocale, t } = useI18n();
  const [wsUrlDraft, setWsUrlDraft] = useState(bridgeSettings.wsUrl);
  const [timeoutDraft, setTimeoutDraft] = useState(String(bridgeSettings.timeoutMs));
  const [autoReconnectDraft, setAutoReconnectDraft] = useState(
    bridgeSettings.autoReconnect
  );
  const [urlValidationError, setUrlValidationError] = useState<string | null>(null);
  const [protocolOpen, setProtocolOpen] = useState(false);
  const fileInputRef = useRef<HTMLInputElement | null>(null);
  const numberLocale = locale === 'en' ? 'en-US' : 'uk-UA';

  const bridgeModeOptions = useMemo<CustomSelectOption<BridgeMode>[]>(
    () => [
      {
        value: 'mock',
        label: t('bridge.mockBridgeLabel'),
        description: t('bridge.mockBridgeDesc'),
      },
      {
        value: 'websocket',
        label: t('bridge.wsBridgeLabel'),
        description: t('bridge.wsBridgeDesc'),
      },
    ],
    [t]
  );

  const timeoutOptions = useMemo<CustomSelectOption<string>[]>(
    () =>
      [3000, 5000, 8000, 15000, 30000].map((val) => ({
        value: String(val),
        label: `${val.toLocaleString(numberLocale)} ${t('common.ms')}`,
      })),
    [numberLocale, t]
  );

  const strategyOptions = useMemo<CustomSelectOption<CheckpointStrategy>[]>(
    () => [
      { value: 'blender_undo_ram', label: t('bridge.stratRam') },
      { value: 'collection_blend', label: t('bridge.stratCol') },
      { value: 'full_blend', label: t('bridge.stratFull') },
    ],
    [t]
  );

  const strategyNotes = useMemo<Record<CheckpointStrategy, string>>(
    () => ({
      blender_undo_ram: t('bridge.stratRamNote'),
      collection_blend: t('bridge.stratColNote'),
      full_blend: t('bridge.stratFullNote'),
    }),
    [t]
  );

  const limitOptions = useMemo<CustomSelectOption<string>[]>(
    () =>
      [5, 10, 12, 20, 30].map((count) => ({
        value: String(count),
        label: t('bridge.limitOption', { count }),
      })),
    [t]
  );

  const languageOptions = useMemo<CustomSelectOption<Locale>[]>(
    () => [
      { value: 'uk', label: t('bridge.langUk') },
      { value: 'en', label: t('bridge.langEn') },
    ],
    [t]
  );

  const protocolActions = useMemo(
    () => [
      { action: 'run_kit', desc: t('bridge.actRunKit') },
      { action: 'run_macro', desc: t('bridge.actRunMacro') },
      { action: 'set_scope', desc: t('bridge.actSetScope') },
      { action: 'preview_2x2', desc: t('bridge.actPreview2x2') },
      { action: 'rollback', desc: t('bridge.actRollback') },
    ],
    [t]
  );

  const protocolReference = PROTOCOL_REFERENCE_BY_LOCALE[locale];

  useEffect(() => {
    setWsUrlDraft(bridgeSettings.wsUrl);
    setTimeoutDraft(String(bridgeSettings.timeoutMs));
    setAutoReconnectDraft(bridgeSettings.autoReconnect);
  }, [
    bridgeSettings.wsUrl,
    bridgeSettings.timeoutMs,
    bridgeSettings.autoReconnect,
  ]);

  const autoCount = checkpoints.filter((c) => c.source === 'auto').length;
  const manualCount = checkpoints.filter((c) => c.source === 'manual').length;

  const statusMeta =
    bridgeMode === 'mock'
      ? {
          label: t('bridge.statusMock'),
          dotClass: 'bg-[#22C55E]',
          textClass: 'text-[#22C55E]',
        }
      : wsState === 'connected'
        ? {
            label: t('bridge.statusConnected'),
            dotClass: 'bg-[#22C55E]',
            textClass: 'text-[#22C55E]',
          }
        : wsState === 'connecting'
          ? {
              label: t('bridge.statusConnecting'),
              dotClass: 'bg-[#F59E0B] animate-pulse',
              textClass: 'text-[#F59E0B]',
            }
          : wsState === 'error'
            ? {
                label: t('bridge.statusError'),
                dotClass: 'bg-[#EF4444]',
                textClass: 'text-[#EF4444]',
              }
            : {
                label: t('bridge.statusDisconnected'),
                dotClass: 'bg-[#64748B]',
                textClass: 'text-[#94A3B8]',
              };

  const handleSaveWsParams = (event: React.FormEvent) => {
    event.preventDefault();
    const trimmed = wsUrlDraft.trim();
    if (!trimmed.startsWith('ws://') && !trimmed.startsWith('wss://')) {
      setUrlValidationError(t('bridge.urlError'));
      return;
    }
    setUrlValidationError(null);
    onSaveBridgeSettings(
      {
        ...bridgeSettings,
        wsUrl: trimmed,
        timeoutMs: Number(timeoutDraft) || 8000,
        autoReconnect: autoReconnectDraft,
      },
      true
    );
  };

  const handlePolicyPatch = (patch: Partial<BridgeSettings>) => {
    onSaveBridgeSettings({ ...bridgeSettings, ...patch }, false);
  };

  const handleFileChange = (event: React.ChangeEvent<HTMLInputElement>) => {
    const file = event.target.files?.[0];
    event.target.value = '';
    if (!file) return;

    const reader = new FileReader();
    reader.onload = () => {
      const text = typeof reader.result === 'string' ? reader.result : '';
      const result = parseAndValidateConfigJson(text, locale);
      if (result.ok) {
        onRequestImportConfig(result.config);
      } else if ('error' in result) {
        onImportError(result.error);
      }
    };
    reader.onerror = () => {
      onImportError(t('bridge.importReadError'));
    };
    reader.readAsText(file);
  };

  const isWsConnected = bridgeMode === 'websocket' && wsState === 'connected';

  return (
    <div className="flex-1 min-h-0 flex flex-col bg-[#11141B]">
      <div className="flex-1 min-h-0 overflow-y-auto p-4">
        <div className="grid grid-cols-1 lg:grid-cols-2 gap-3.5 items-start">
          {/* LEFT COLUMN: Connection & Protocol Diagnostics */}
          <div className="space-y-3.5">
            {/* Connection Status Card */}
            <section className="rounded-lg bg-[#13161D] border border-[#262C3A] p-3.5 space-y-3">
              <div className="flex items-center justify-between gap-2">
                <div className="flex items-center gap-2 min-w-0">
                  <span
                    className={`w-2.5 h-2.5 rounded-full shrink-0 ${statusMeta.dotClass}`}
                    aria-hidden="true"
                  />
                  <h2 className="text-xs font-semibold text-[#F1F4F9] truncate">
                    {t('bridge.connStatusTitle')}
                  </h2>
                </div>
                <span className={`text-xs font-semibold ${statusMeta.textClass}`}>
                  {statusMeta.label}
                </span>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5 items-end">
                <div>
                  <span className="block text-[11px] text-[#7E899E] mb-1">
                    {t('bridge.activeBridge')}
                  </span>
                  <CustomSelect<BridgeMode>
                    value={bridgeMode}
                    options={bridgeModeOptions}
                    onChange={onBridgeModeChange}
                    ariaLabel={t('bridge.activeBridgeAria')}
                    className="w-full"
                  />
                </div>

                <div className="rounded-md bg-[#101319] border border-[#222836] px-2.5 py-1.5 flex items-center justify-between">
                  <span className="text-[11px] text-[#7E899E]">
                    {t('bridge.lastPing')}
                  </span>
                  <span className="font-mono tabular-nums text-xs font-medium text-[#E6EAF2]">
                    {lastPingMs !== null ? `${lastPingMs} ${t('common.ms')}` : '—'}
                  </span>
                </div>
              </div>

              {bridgeMode === 'websocket' && lastError && (
                <div className="rounded-md bg-[#EF4444]/10 border border-[#EF4444]/35 px-2.5 py-2 flex items-start gap-2 text-[11px] text-[#FECACA] leading-snug">
                  <AlertCircle className="w-3.5 h-3.5 text-[#EF4444] shrink-0 mt-0.5" />
                  <span>{lastError}</span>
                </div>
              )}

              <div className="flex flex-wrap items-center gap-2 pt-0.5">
                {bridgeMode === 'websocket' ? (
                  isWsConnected ? (
                    <button
                      type="button"
                      onClick={onDisconnectWs}
                      className="inline-flex items-center gap-1.5 h-8 px-3 rounded-md bg-[#1A1F29] border border-[#EF4444]/45 text-xs font-medium text-[#FCA5A5] hover:bg-[#EF4444]/15 transition-colors cursor-pointer"
                    >
                      <Plug className="w-3.5 h-3.5" />
                      <span>{t('bridge.disconnectBtn')}</span>
                    </button>
                  ) : (
                    <button
                      type="button"
                      disabled={isConnecting}
                      onClick={() => onConnectWs(wsUrlDraft.trim() || bridgeSettings.wsUrl)}
                      className="inline-flex items-center gap-1.5 h-8 px-3 rounded-md bg-[#F5792A] text-[#0B0D11] text-xs font-semibold hover:bg-[#FF883E] transition-colors cursor-pointer disabled:opacity-50"
                    >
                      {isConnecting ? (
                        <Loader2 className="w-3.5 h-3.5 animate-spin" />
                      ) : (
                        <PlugZap className="w-3.5 h-3.5" />
                      )}
                      <span>
                        {isConnecting
                          ? t('bridge.connectingBtn')
                          : t('bridge.connectBtn')}
                      </span>
                    </button>
                  )
                ) : (
                  <span className="text-[11px] text-[#7E899E]">
                    {t('bridge.mockLocalNote')}
                  </span>
                )}

                <button
                  type="button"
                  disabled={isPinging}
                  onClick={onPing}
                  className="inline-flex items-center gap-1.5 h-8 px-3 rounded-md bg-[#1A1F29] border border-[#262C3A] text-xs font-medium text-[#E6EAF2] hover:bg-[#222938] hover:border-[#3A4459] transition-colors cursor-pointer disabled:opacity-45 ml-auto"
                >
                  {isPinging ? (
                    <Loader2 className="w-3.5 h-3.5 text-[#F5792A] animate-spin" />
                  ) : (
                    <Activity className="w-3.5 h-3.5 text-[#F5792A]" />
                  )}
                  <span>{t('bridge.testPing')}</span>
                </button>
              </div>
            </section>

            {/* WebSocket Parameters Card */}
            <form
              onSubmit={handleSaveWsParams}
              className="rounded-lg bg-[#13161D] border border-[#262C3A] p-3.5 space-y-3"
            >
              <h2 className="text-xs font-semibold text-[#F1F4F9]">
                {t('bridge.wsParamsTitle')}
              </h2>

              <div className="space-y-2.5">
                <div>
                  <label
                    htmlFor="ws-url-input"
                    className="block text-[11px] text-[#7E899E] mb-1"
                  >
                    {t('bridge.wsUrlLabel')}
                  </label>
                  <input
                    id="ws-url-input"
                    type="text"
                    value={wsUrlDraft}
                    onChange={(e) => {
                      setWsUrlDraft(e.target.value);
                      setUrlValidationError(null);
                    }}
                    placeholder="ws://127.0.0.1:8765"
                    className="w-full h-8 px-2.5 rounded-md bg-[#1A1F29] border border-[#262C3A] font-mono text-xs text-[#E6EAF2] placeholder:text-[#667085] focus:outline-none focus:border-[#F5792A]/70"
                  />
                  {urlValidationError && (
                    <p className="mt-1 text-[11px] text-[#FCA5A5]">
                      {urlValidationError}
                    </p>
                  )}
                </div>

                <div>
                  <span className="block text-[11px] text-[#7E899E] mb-1">
                    {t('bridge.timeoutLabel')}
                  </span>
                  <CustomSelect<string>
                    value={timeoutDraft}
                    options={timeoutOptions}
                    onChange={setTimeoutDraft}
                    ariaLabel={t('bridge.timeoutAria')}
                    className="w-full"
                  />
                </div>

                <ToggleSwitchRow
                  label={t('bridge.autoReconnect')}
                  description={t('bridge.autoReconnectDesc')}
                  checked={autoReconnectDraft}
                  onChange={setAutoReconnectDraft}
                />
              </div>

              <div className="pt-1 flex justify-end">
                <button
                  type="submit"
                  className="inline-flex items-center gap-1.5 h-8 px-3 rounded-md bg-[#1A1F29] border border-[#262C3A] text-xs font-medium text-[#E6EAF2] hover:bg-[#222938] hover:border-[#F5792A]/60 transition-colors cursor-pointer"
                >
                  <Save className="w-3.5 h-3.5 text-[#F5792A]" />
                  <span>{t('bridge.saveParams')}</span>
                </button>
              </div>
            </form>

            {/* Collapsible WS Protocol Reference */}
            <section className="rounded-lg bg-[#13161D] border border-[#262C3A] overflow-hidden">
              <button
                type="button"
                onClick={() => setProtocolOpen((prev) => !prev)}
                className="w-full px-3.5 py-2.5 flex items-center justify-between gap-2 text-xs font-semibold text-[#E6EAF2] hover:bg-[#171C27] transition-colors cursor-pointer"
              >
                <span>{t('bridge.protocolTitle')}</span>
                {protocolOpen ? (
                  <ChevronUp className="w-3.5 h-3.5 text-[#7E899E]" />
                ) : (
                  <ChevronDown className="w-3.5 h-3.5 text-[#7E899E]" />
                )}
              </button>

              {protocolOpen && (
                <div className="px-3.5 pb-3.5 pt-1 border-t border-[#222836] space-y-2.5">
                  <div className="flex items-center justify-between gap-2">
                    <span className="text-[11px] text-[#7E899E]">
                      {t('bridge.protocolSubtitle')}
                    </span>
                    <button
                      type="button"
                      onClick={() => onCopyProtocol(protocolReference)}
                      className="inline-flex items-center gap-1 text-[11px] font-medium text-[#CBD3E1] hover:text-white cursor-pointer"
                    >
                      <Copy className="w-3 h-3" />
                      <span>{t('common.copy')}</span>
                    </button>
                  </div>

                  <pre className="p-2.5 rounded-md bg-[#0D1016] border border-[#222836] font-mono text-[10.5px] leading-relaxed text-[#CBD3E1] overflow-x-auto whitespace-pre-wrap">
                    {protocolReference}
                  </pre>

                  <div className="space-y-1">
                    {protocolActions.map((item) => (
                      <div
                        key={item.action}
                        className="flex items-baseline gap-2 text-[11px]"
                      >
                        <code className="font-mono text-[#F5792A] shrink-0">
                          {item.action}
                        </code>
                        <span className="text-[#8C96AA]">{item.desc}</span>
                      </div>
                    ))}
                  </div>
                </div>
              )}
            </section>
          </div>

          {/* RIGHT COLUMN: Checkpoint Policy & Backup */}
          <div className="space-y-3.5">
            {/* Checkpoint Strategy Card */}
            <section className="rounded-lg bg-[#13161D] border border-[#262C3A] p-3.5 space-y-3">
              <div className="flex items-center justify-between gap-2">
                <div className="flex items-center gap-2 min-w-0">
                  <ShieldCheck className="w-4 h-4 text-[#F5792A] shrink-0" />
                  <h2 className="text-xs font-semibold text-[#F1F4F9] truncate">
                    {t('bridge.policyTitle')}
                  </h2>
                </div>
              </div>

              <div>
                <span className="block text-[11px] text-[#7E899E] mb-1">
                  {t('bridge.strategyLabel')}
                </span>
                <CustomSelect<CheckpointStrategy>
                  value={bridgeSettings.checkpointStrategy}
                  options={strategyOptions}
                  onChange={(strategy) =>
                    handlePolicyPatch({ checkpointStrategy: strategy })
                  }
                  ariaLabel={t('bridge.strategyAria')}
                  className="w-full"
                />
                <p className="mt-1.5 text-[11px] text-[#8C96AA] leading-relaxed">
                  {strategyNotes[bridgeSettings.checkpointStrategy]}
                </p>
              </div>

              <div>
                <div className="flex items-center justify-between gap-2 mb-1">
                  <span className="text-[11px] text-[#7E899E]">
                    {t('bridge.limitLabel')}
                  </span>
                  <span className="font-mono tabular-nums text-[11px] text-[#CBD3E1]">
                    {t('bridge.limitCountStats', {
                      auto: autoCount,
                      max: bridgeSettings.maxAutoCheckpoints,
                      manual: manualCount,
                    })}
                  </span>
                </div>
                <CustomSelect<string>
                  value={String(bridgeSettings.maxAutoCheckpoints)}
                  options={limitOptions}
                  onChange={(val) =>
                    handlePolicyPatch({ maxAutoCheckpoints: Number(val) || 12 })
                  }
                  ariaLabel={t('bridge.limitAria')}
                  className="w-full"
                />
              </div>

              <div className="pt-1 border-t border-[#222836] divide-y divide-[#1E2330]">
                <ToggleSwitchRow
                  label={t('bridge.autoCpLabel')}
                  description={t('bridge.autoCpDesc')}
                  checked={bridgeSettings.autoCheckpointBeforeAi}
                  onChange={(val) =>
                    handlePolicyPatch({ autoCheckpointBeforeAi: val })
                  }
                />
                <ToggleSwitchRow
                  label={t('bridge.protectManualLabel')}
                  description={t('bridge.protectManualDesc')}
                  checked={bridgeSettings.protectManualCheckpoints}
                  onChange={(val) =>
                    handlePolicyPatch({ protectManualCheckpoints: val })
                  }
                />
              </div>
            </section>

            {/* Config, Language & Data Management Card */}
            <section className="rounded-lg bg-[#13161D] border border-[#262C3A] p-3.5 space-y-3">
              <div>
                <h2 className="text-xs font-semibold text-[#F1F4F9]">
                  {t('bridge.configTitle')}
                </h2>
                <p className="mt-1 text-[11px] text-[#8C96AA] leading-relaxed">
                  {t('bridge.configDesc', { count: customMacroCount })}
                </p>
              </div>

              <div>
                <span className="block text-[11px] text-[#7E899E] mb-1">
                  {t('bridge.languageLabel')}
                </span>
                <CustomSelect<Locale>
                  value={locale}
                  options={languageOptions}
                  onChange={setLocale}
                  ariaLabel={t('bridge.languageAria')}
                  className="w-full"
                />
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
                <button
                  type="button"
                  onClick={onExportConfig}
                  className="inline-flex items-center justify-center gap-1.5 h-8 px-3 rounded-md bg-[#1A1F29] border border-[#262C3A] text-xs font-medium text-[#E6EAF2] hover:bg-[#222938] hover:border-[#3A4459] transition-colors cursor-pointer whitespace-nowrap"
                >
                  <Download className="w-3.5 h-3.5 text-[#F5792A]" />
                  <span>{t('bridge.exportBtn')}</span>
                </button>

                <button
                  type="button"
                  onClick={() => fileInputRef.current?.click()}
                  className="inline-flex items-center justify-center gap-1.5 h-8 px-3 rounded-md bg-[#1A1F29] border border-[#262C3A] text-xs font-medium text-[#E6EAF2] hover:bg-[#222938] hover:border-[#3A4459] transition-colors cursor-pointer whitespace-nowrap"
                >
                  <Upload className="w-3.5 h-3.5 text-[#7DD3FC]" />
                  <span>{t('bridge.importBtn')}</span>
                </button>

                <input
                  ref={fileInputRef}
                  type="file"
                  accept=".json,application/json"
                  onChange={handleFileChange}
                  className="hidden"
                  aria-label={t('bridge.importFileAria')}
                />
              </div>

              <div className="pt-2.5 border-t border-[#222836] flex items-center justify-between gap-3">
                <div className="min-w-0">
                  <div className="text-xs font-medium text-[#FCA5A5]">
                    {t('bridge.resetTitle')}
                  </div>
                  <div className="text-[11px] text-[#7E899E]">
                    {t('bridge.resetDesc')}
                  </div>
                </div>
                <button
                  type="button"
                  onClick={onRequestResetAll}
                  className="inline-flex items-center gap-1.5 h-8 px-3 rounded-md bg-[#EF4444]/12 border border-[#EF4444]/40 text-xs font-semibold text-[#FCA5A5] hover:bg-[#EF4444] hover:text-white transition-colors cursor-pointer whitespace-nowrap shrink-0"
                >
                  <RotateCcw className="w-3.5 h-3.5" />
                  <span>{t('bridge.resetBtn')}</span>
                </button>
              </div>
            </section>
          </div>
        </div>
      </div>

      {/* Bottom Metrics Strip */}
      <footer className="px-4 py-2 bg-[#101319] border-t border-[#262C3A] flex flex-wrap items-center justify-between gap-2 text-[11.5px] shrink-0">
        <div className="flex items-center gap-2 text-[#9EA8BC] font-mono tabular-nums flex-wrap">
          <span className="font-sans font-medium text-[#E6EAF2]">
            {t('bridge.footerLabel')}
          </span>
          <span className="text-[#4B5568]" aria-hidden="true">
            ·
          </span>
          <span className="truncate max-w-[210px] text-[#CBD3E1]">
            {bridgeMode === 'mock' ? t('bridge.footerMock') : bridgeSettings.wsUrl}
          </span>
          <span className="text-[#4B5568]" aria-hidden="true">
            •
          </span>
          <span>
            {t('bridge.footerTimeout', { ms: bridgeSettings.timeoutMs })}
          </span>
        </div>

        <div className="flex items-center gap-2 text-[11px] text-[#7E899E] font-mono tabular-nums">
          <span>
            {t('bridge.footerBuffer', {
              auto: autoCount,
              max: bridgeSettings.maxAutoCheckpoints,
            })}
          </span>
          {dryRun && (
            <>
              <span className="text-[#4B5568]" aria-hidden="true">
                ·
              </span>
              <span className="font-sans font-medium text-[#F59E0B]">
                {t('common.dryRunActive')}
              </span>
            </>
          )}
        </div>
      </footer>
    </div>
  );
};
