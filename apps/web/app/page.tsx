'use client';

import { useRouter } from 'next/navigation';
import { useEffect, useState, type FormEvent } from 'react';
import { api } from '@/lib/api';
import styles from './login.module.css';

type Mode = 'public' | 'linked';

export default function LoginPage() {
  const router = useRouter();
  const [mode, setMode] = useState<Mode>('linked');
  const [onlineId, setOnlineId] = useState('');
  const [npsso, setNpsso] = useState('');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  // Já logado? Vai direto para o painel.
  useEffect(() => {
    api.me().then(() => router.replace('/dashboard')).catch(() => undefined);
  }, [router]);

  async function submit(e: FormEvent) {
    e.preventDefault();
    setBusy(true);
    setError(null);
    try {
      if (mode === 'public') await api.loginPublic(onlineId.trim());
      else await api.linkAccount(npsso.trim());
      setNpsso('');
      router.push('/dashboard');
    } catch (err) {
      setError((err as Error).message);
    } finally {
      setBusy(false);
    }
  }

  return (
    <main className={`band ${styles.page}`}>
      <div className={`wrap ${styles.grid}`}>
        <section>
          <h1 className={`grad ${styles.title}`}>Seu backlog, pelo veredito dos troféus.</h1>
          <p className="lead">
            Conecte sua conta PSN e veja o que você zerou de verdade, o que ficou pela metade e o que jogar a seguir, com
            base no que você costuma terminar.
          </p>
          <ul className={styles.points}>
            <li>Detecta o troféu de final de cada jogo</li>
            <li>Separa zerados, pela metade e nunca jogados</li>
            <li>Recomenda pelo que você zera, com o motivo</li>
          </ul>
        </section>

        <form className={`glass ${styles.card}`} onSubmit={submit}>
          <div className={styles.tabs} role="tablist" aria-label="Como entrar">
            <button type="button" role="tab" aria-selected={mode === 'linked'} onClick={() => setMode('linked')}>
              Vincular conta
            </button>
            <button type="button" role="tab" aria-selected={mode === 'public'} onClick={() => setMode('public')}>
              Só o PSN ID
            </button>
          </div>

          {mode === 'linked' ? (
            <>
              <p className={styles.help}>Mostra também sua biblioteca comprada e o tempo de jogo.</p>
              <ol className={styles.steps}>
                <li>
                  Entre na sua conta em{' '}
                  <a href="https://www.playstation.com/" target="_blank" rel="noreferrer">
                    playstation.com
                  </a>
                  .
                </li>
                <li>
                  No mesmo navegador, abra{' '}
                  <a href="https://ca.account.sony.com/api/v1/ssocookie" target="_blank" rel="noreferrer">
                    ca.account.sony.com/api/v1/ssocookie
                  </a>
                  .
                </li>
                <li>Copie o valor de &quot;npsso&quot; (64 caracteres) e cole abaixo.</li>
              </ol>
              <label className={styles.label} htmlFor="npsso">
                NPSSO
              </label>
              <input
                id="npsso"
                className="input"
                type="password"
                autoComplete="off"
                spellCheck={false}
                value={npsso}
                onChange={(e) => setNpsso(e.target.value)}
                placeholder="Cole o token ou o JSON inteiro"
                required
              />
              <p className={styles.note}>
                O NPSSO vale como a sua senha. Ele é usado uma vez para gerar um token de acesso e descartado; o token
                fica criptografado e você pode apagar tudo quando quiser.
              </p>
            </>
          ) : (
            <>
              <p className={styles.help}>Lê só os troféus públicos. Seus troféus precisam estar visíveis para todos na PSN.</p>
              <label className={styles.label} htmlFor="onlineId">
                PSN ID
              </label>
              <input
                id="onlineId"
                className="input"
                autoComplete="username"
                spellCheck={false}
                value={onlineId}
                onChange={(e) => setOnlineId(e.target.value)}
                placeholder="ex.: crisgamer1"
                required
              />
            </>
          )}

          {error && <p className="error" role="alert">{error}</p>}
          <button className={`btn ${styles.submit}`} disabled={busy}>
            {busy ? 'Conectando…' : mode === 'linked' ? 'Vincular e entrar' : 'Ver meus troféus'}
          </button>
          <p className={styles.fine}>
            Usa a API não oficial da PSN (biblioteca psn-api). Não é afiliado à Sony.
          </p>
        </form>
      </div>
    </main>
  );
}
