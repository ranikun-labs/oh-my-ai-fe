import '@/styles/legal.css';

import { useId } from 'react';

import {
  DISCONNECT_APPS,
  OFFICIAL_APPS_COPY,
  disconnectAppName,
} from '@/constants/official-apps-copy';

interface DisconnectAppPickerProps {
  value: string | null;
  onChange: (clientId: string) => void;
  disabled?: boolean;
}

// 연결을 끊을 앱 고르기. 처음에는 아무것도 고르지 않는다. 고르면 어느 앱을 끊는지 이름으로 다시 확인시킨다.
export function DisconnectAppPicker({ value, onChange, disabled }: DisconnectAppPickerProps) {
  const id = useId();
  const name = disconnectAppName(value);
  return (
    <>
      <fieldset aria-describedby={id} disabled={disabled}>
        <legend className="beta-label">{OFFICIAL_APPS_COPY.legend}</legend>
        {DISCONNECT_APPS.map((app) => (
          <label key={app.clientId} className="signup-check">
            <input
              type="radio"
              name={'app-' + id}
              checked={value === app.clientId}
              style={{ accentColor: 'var(--beta-accent)' }}
              onChange={() => onChange(app.clientId)}
            />
            <span>{app.name}</span>
          </label>
        ))}
        <p id={id} className="beta-note">
          {OFFICIAL_APPS_COPY.hint}
        </p>
      </fieldset>
      <p role="status">
        {name === null ? (
          OFFICIAL_APPS_COPY.pickFirst
        ) : (
          <>
            <strong>{name}</strong>
            {OFFICIAL_APPS_COPY.confirm}
          </>
        )}
      </p>
    </>
  );
}
