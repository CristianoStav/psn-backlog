'use client';

import type { Dashboard, GameStatus, SyncStatus } from '@psn-backlog/shared';
import { useRouter } from 'next/navigation';
import { useCallback, useEffect, useState } from 'react';
import { Hall } from '@/components/Hall';
import { Library } from '@/components/Library';
import { RecCard } from '@/components/RecCard';
import { Ring } from '@/components/Ring';
import cards from '@/components/cards.module.css';
import { api, ApiError } from '@/lib/api';
import styles from './dashboard.module.css';

export default function DashboardPage() {
  const router = useRouter();
  const [data, setData] = useState<Dashboard | null>(null);
  const [sync, setSync] = useState<SyncStatus | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [confirmDelete, setConfirmDelete] = useState(false);

  const load = useCallback(async () => {
    try {
      const d = await api.dashboard();
      setData(d);
      setSync(d.sync);
    } catch (err) {
      if (err instanceof ApiError && err.status === 401) router.replace('/');
      else setError((err as Error).message);
    }
  }, [router]);

  useEffect(() => {
    load();
  }, [load]);

  // Enquanto sincroniza, chama /sync/step em sequência. Sem worker (Vercel) é isso que faz o trabalho andar;
  // com worker, a rota só devolve o progresso.
  useEffect(() => {
    if (sync?.state !== 'queued' && sync?.state !== 'running') return;
    let cancelled = false;
    (async () => {
      let failures = 0;
      while (!cancelled) {
        try {
          const s = await api.syncStep();
          failures = 0;
          if (cancelled) return;
          setSync(s);
          if (s.state === 'done' || s.state === 'error') {
            load();
            return;
          }
        } catch {
          // Servidor acordando ou reiniciando: espera um pouco mais e tenta de novo.
          failures++;
          if (failures >= 8) return;
        }
        await new Promise((r) => setTimeout(r, failures ? 5000 : 1500));
      }
    })();
    return () => {
      cancelled = true;
    };
  }, [sync?.state, load]);

  async function resync() {
    const r = await api.sync(true);
    if (r.queued) setSync((s) => (s ? { ...s, state: 'queued', step: 'Na fila' } : s));
  }

  async function override(titleId: string, status: GameStatus | null) {
    await api.setStatus(titleId, status);
    await load();
  }

  async function logout() {
    await api.logout();
    router.replace('/');
  }

  async function deleteAccount() {
    await api.deleteAccount();
    router.replace('/');
  }

  if (error) {
    return (
      <main className="band">
        <div className="wrap">
          <p className="error">{error}</p>
          <button className="btn ghost" onClick={() => { setError(null); load(); }}>Tentar de novo</button>
        </div>
      </main>
    );
  }
  if (!data) {
    return (
      <main className="band">
        <div className={`wrap ${styles.loading}`}>Carregando seu backlog…</div>
      </main>
    );
  }

  const { stats, user } = data;
  const lib = stats.library;
  const syncing = sync?.state === 'queued' || sync?.state === 'running';
  const empty = stats.libraryTotal === 0;

  return (
    <main>
      <header className={`band ${styles.head}`}>
        <div className={`wrap ${styles.bar}`}>
          <div className={styles.who}>
            {user.avatarUrl ? (
              // eslint-disable-next-line @next/next/no-img-element
              <img src={user.avatarUrl} alt="" width={36} height={36} referrerPolicy="no-referrer" />
            ) : (
              <i />
            )}
            <b>{user.onlineId}</b>
            <span>{user.mode === 'linked' ? 'conta vinculada' : 'troféus públicos'}</span>
          </div>
          <div className={styles.actions}>
            <button className="btn ghost" onClick={resync} disabled={syncing}>
              {syncing ? 'Sincronizando…' : 'Sincronizar'}
            </button>
            <button className="btn ghost" onClick={logout}>Sair</button>
          </div>
        </div>
        {syncing && (
          <div className={`wrap glass ${styles.sync}`} role="status">
            <span>{sync?.step ?? 'Na fila'}</span>
            <div className="bar">
              <i style={{ width: `${sync && sync.total ? Math.max(5, (sync.progress / sync.total) * 100) : 5}%` }} />
            </div>
            <small>A primeira sincronização baixa a lista de troféus de cada jogo e pode levar alguns minutos.</small>
          </div>
        )}
        {sync?.state === 'error' && (
          <div className={`wrap glass ${styles.sync}`} role="alert">
            <span className="error" style={{ margin: 0 }}>A sincronização falhou: {sync.error}</span>
          </div>
        )}
      </header>

      <section className="band" style={{ paddingTop: 8 }}>
        <div className={`wrap ${styles.hero}`}>
          <div>
            <h1 className={`grad ${styles.title}`}>
              {empty ? 'Montando seu backlog…' : `${stats.finishedTotal} zerados. ${lib.PELA_METADE} pela metade.`}
            </h1>
            {!empty && (
              <p className="lead">
                Dos {stats.libraryTotal} jogos que você tem ou já jogou, {lib.ZERADO} estão zerados e {lib.SEM_FINAL} não têm
                troféu de final (esporte, corrida, online). O backlog de verdade: {lib.PELA_METADE} pela metade e {lib.NUNCA_JOGADO} nunca
                jogados{stats.plusShareOfNeverPlayed ? `, ${stats.plusShareOfNeverPlayed}% deles resgatados da PS Plus` : ''}.
              </p>
            )}
            <div className={styles.stats}>
              <div className="glass"><b>{stats.finishedTotal}</b><span>zerados, contando todos os consoles</span></div>
              <div className="glass"><b>{stats.platinums}</b><span>platinas</span></div>
              <div className="glass"><b>{lib.PELA_METADE}</b><span>pela metade</span></div>
              <div className="glass"><b>{lib.NUNCA_JOGADO}</b><span>nunca jogados</span></div>
            </div>
          </div>
          <Ring counts={lib} total={stats.libraryTotal} center={lib.ZERADO} label={`zerados de ${stats.libraryTotal}`} />
        </div>
      </section>

      <section className="band">
        <div className="wrap">
          <h2>Termine o que começou</h2>
          <p className="lead">Jogos com troféus em que ainda falta o de final da história, ordenados pelo que mais combina com o que você costuma zerar.</p>
          {data.finish.length ? (
            <div className={cards.grid}>
              {data.finish.map((r, i) => <RecCard key={r.titleId} rec={r} rank={i + 1} kind="finish" />)}
            </div>
          ) : (
            <p className={cards.empty}>Nada pela metade por aqui{syncing ? ' ainda' : ''}.</p>
          )}
        </div>
      </section>

      <section className="band">
        <div className="wrap">
          <h2>Nunca jogados: comece por estes</h2>
          <p className="lead">
            {user.mode === 'linked'
              ? 'Estão na sua biblioteca e você não tem nenhum troféu neles.'
              : 'Vincule a conta para ver sua biblioteca comprada e receber sugestões do que começar.'}
          </p>
          {data.start.length > 0 && (
            <div className={cards.grid}>
              {data.start.map((r, i) => <RecCard key={r.titleId} rec={r} rank={i + 1} kind="start" />)}
            </div>
          )}
        </div>
      </section>

      <section className="band">
        <div className="wrap">
          <h2>Mural dos zerados</h2>
          <p className="lead">{data.hall.length} jogos com troféu de final ou platina, do último jogado ao mais antigo.</p>
          <Hall games={data.hall} />
        </div>
      </section>

      <section className="band">
        <div className="wrap">
          <h2>Biblioteca inteira</h2>
          <p className="lead">Toque no status para corrigir quando o detector errar. A correção fica salva e vale nas próximas sincronizações.</p>
          <Library games={data.library} onOverride={override} />
        </div>
      </section>

      <footer className={`band ${styles.foot}`}>
        <div className="wrap">
          <p>
            Zerado = você tem o troféu de final da história (um final, os créditos ou todos os capítulos) ou a platina.
            Última sincronização: {sync?.lastSyncAt ? new Date(sync.lastSyncAt).toLocaleString('pt-BR') : 'em andamento'}.
          </p>
          {confirmDelete ? (
            <div className={styles.confirm}>
              <span>Apagar sua conta e os tokens da PSN guardados aqui?</span>
              <button className="btn ghost" onClick={() => setConfirmDelete(false)}>Cancelar</button>
              <button className="btn" onClick={deleteAccount}>Apagar</button>
            </div>
          ) : (
            <button className={styles.link} onClick={() => setConfirmDelete(true)}>Apagar minha conta</button>
          )}
        </div>
      </footer>
    </main>
  );
}
