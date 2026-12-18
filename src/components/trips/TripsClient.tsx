'use client';
// Minhas Viagens: Redesign Bento moderno, Autocomplete em Origem/Destino e garantia de perfil.
// R6: aqui só se lista, abre, cria e exclui. Nome, status, datas, viajantes e teto se editam no Meu Pacote.
// R6d: "Meus Roteiros" (logado) ou "Pacotes de Exemplo" (sem login). Os exemplos aparecem embaixo,
// não contam no limite de 5, e a administradora publica/tira pacotes dos exemplos.
import React, { useEffect, useState } from 'react';
import Link from 'next/link';
import { toast } from 'sonner';
import { trackEvent } from '@/lib/events/client'; // R5
import { 
  Plus, 
  Trash2, 
  Briefcase, 
  MapPin, 
  Calendar, 
  Users, 
  Wallet, 
  Plane,
  Compass,
  ArrowRight,
  CheckCircle2,
  AlertCircle,
  Eye,
  Star,
  User as UserIcon,
} from 'lucide-react';
import { useAuth } from '@/hooks/useAuth';
import { useTrips } from '@/hooks/useTrips';
import { LoginRequired } from '@/components/LoginRequired';
import { AutocompleteInput } from '@/components/search/AutocompleteInput';
import { cityName, extractIata } from '@/lib/iata';
import { formatBRL, formatDate, parseMoney } from '@/lib/format';
import { linkDestination } from '@/lib/destinations/client'; // R6
import type { Trip, TripStatus } from '@/types';
import styles from '@/styles/Trips.module.css';

const STATUS_LABEL: Record<TripStatus, string> = {
  planejamento: 'Planejamento',
  reservado: 'Reservado',
  concluido: 'Concluída',
  arquivado: 'Arquivada',
};

const EMPTY_FORM = { 
  title: '', 
  origin: '', 
  destination: '', 
  start: '', 
  end: '', 
  travelers: '1', 
  budget: '', 
  flexible: false 
};

export function TripsClient() {
  const { supabase, user, loading: authLoading, configured, signIn } = useAuth();
  const { trips, samples, reload, loading } = useTrips(supabase, user, undefined, { includeSamples: true });
  const [maxTrips, setMaxTrips] = useState<number | null>(null);
  const [isAdmin, setIsAdmin] = useState(false); // R6d
  const [form, setForm] = useState(EMPTY_FORM);
  const [error, setError] = useState<string | null>(null);
  const [ok, setOk] = useState<string | null>(null);
  const [submitting, setSubmitting] = useState(false);

  // Garante que o perfil existe em public.profiles para não dar foreign key constraint
  const ensureProfile = async () => {
    if (!supabase || !user) return false;
    try {
      const { error: profileErr } = await supabase
        .from('profiles')
        .upsert(
          {
            id: user.id,
            email: user.email || '',
            full_name: (user.user_metadata?.full_name || user.user_metadata?.name || 'Viajante').slice(0, 100),
            avatar_url: user.user_metadata?.avatar_url || null,
            last_sign_in_at: new Date().toISOString(),
          },
          { onConflict: 'id' }
        );
      if (profileErr) {
        console.warn('Upsert de perfil avisou:', profileErr.message);
      }
      return true;
    } catch {
      return true;
    }
  };

  useEffect(() => {
    if (!supabase || !user) return;
    ensureProfile();
    supabase
      .from('profiles')
      .select('*')
      .eq('id', user.id)
      .maybeSingle()
      .then(({ data }) => {
        setMaxTrips(data?.max_trips ?? 5);
        setIsAdmin(Boolean((data as { is_admin?: boolean } | null)?.is_admin)); // R6d
      });
  }, [supabase, user]);

  const activeCount = trips.filter((t) => t.status !== 'arquivado').length;

  const create = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!supabase || !user) return;
    setError(null);
    setOk(null);

    if (!form.destination.trim()) {
      return setError('Informe o destino da viagem.');
    }
    if (form.start && form.end && form.end < form.start) {
      return setError('A data de volta precisa ser depois da data de ida.');
    }

    setSubmitting(true);
    await ensureProfile();

    const destCity = cityName(form.destination).slice(0, 100);
    const title = (form.title.trim() || `Viagem para ${destCity}`).slice(0, 150);

    const { data: created, error: err } = await supabase.from('trips').insert({
      user_id: user.id,
      title,
      origin_city: cityName(form.origin || 'São Paulo').slice(0, 100),
      origin_iata: extractIata(form.origin) || null,
      destination_city: destCity,
      destination_iata: extractIata(form.destination) || null,
      start_date: form.start || null,
      end_date: form.end || null,
      is_flexible_dates: form.flexible,
      travelers_count: Math.min(50, Math.max(1, Number(form.travelers) || 1)),
      budget_limit: parseMoney(form.budget) ?? 0,
    }).select('id').single();

    setSubmitting(false);

    if (err) {
      if (err.message.includes('foreign key constraint')) {
        return setError('Sua conta precisa ser sincronizada com o banco. Por favor, execute o script sql/03_fix_profiles_and_trips.sql no Supabase.');
      }
      return setError(err.message);
    }

    trackEvent('trip_created', { destination: destCity, source: 'minhas_viagens' }); // R5
    // R6: liga a viagem ao destino (fuso, moeda e foto). Não espera: a viagem já está criada.
    if (created?.id) void linkDestination({ label: form.destination, tripId: created.id, iata: extractIata(form.destination) || null });
    setForm(EMPTY_FORM);
    setOk(`Viagem para ${destCity} criada com sucesso!`);
    reload();
  };

  const remove = (trip: Trip) => {
    if (!supabase) return;
    toast.warning(`Excluir "${trip.title}"?`, {
      description: 'Todos os itens da Caixa de Descobertas e do Pacote desta viagem serão apagados.',
      duration: Infinity,
      action: {
        label: 'Excluir',
        onClick: async () => {
          const { error: err } = await supabase.from('trips').delete().eq('id', trip.id);
          if (err) {
            toast.error('Não foi possível excluir a viagem.', { description: err.message });
            return;
          }
          trackEvent('trip_deleted', { source: 'minhas_viagens' }); // R5
          toast.success(`"${trip.title}" foi excluída.`);
          reload();
        },
      },
      cancel: { label: 'Cancelar', onClick: () => {} },
    });
  };

  // R6d: a administradora publica um pacote como exemplo (ou tira dos exemplos)
  const toggleSample = async (trip: Trip) => {
    if (!supabase) return;
    const next = !trip.is_sample;
    const { error: err } = await supabase.from('trips').update({ is_sample: next }).eq('id', trip.id);
    if (err) {
      toast.error('Não foi possível mudar o exemplo.', { description: err.message });
      return;
    }
    toast.success(next ? `"${trip.title}" agora é um roteiro de exemplo.` : `"${trip.title}" saiu dos exemplos.`, {
      description: next ? 'Quem visita o site vê este pacote, só para olhar. O robô diário mantém as datas 15 dias à frente.' : undefined,
    });
    reload();
  };

  const loggedOut = !authLoading && !user;
  if (loggedOut && !configured) {
    return (
      <main className="gt-page">
        <div className="gt-container">
          <h1 className="gt-title">Roteiros de Exemplo</h1>
          <div style={{ marginTop: '1.5rem' }}>
            <LoginRequired configured={configured} onLogin={signIn} />
          </div>
        </div>
      </main>
    );
  }

  // R6d: cartão de um pacote de exemplo (de outra conta): só abrir
  const sampleCard = (t: Trip) => (
    <article key={t.id} className={styles.tripCard}>
      <div className={styles.tripHead}>
        <h3 className={styles.tripTitleText}>{t.title}</h3>
        <span className={styles.statusBadge}>Exemplo</span>
      </div>
      <div className={styles.routeBadge}>
        <Plane size={15} />
        <span>{t.origin_city}{t.origin_iata ? ` (${t.origin_iata})` : ''}</span>
        <ArrowRight size={14} />
        <strong>{t.destination_city}{t.destination_iata ? ` (${t.destination_iata})` : ''}</strong>
      </div>
      <div className={styles.tripMeta}>
        <span>📅 {t.start_date || t.end_date ? `${formatDate(t.start_date)} a ${formatDate(t.end_date)}` : 'Sem datas'}</span>
        <span>👥 {t.travelers_count} {t.travelers_count === 1 ? 'viajante' : 'viajantes'}</span>
        <span>💰 Teto: {Number(t.budget_limit) > 0 ? formatBRL(t.budget_limit) : 'Livre'}</span>
      </div>
      <div className={styles.tripActions}>
        <Link href={`/package?trip=${t.id}`} className="gt-btn gt-btn-dark gt-btn-sm" style={{ fontWeight: 600 }}>
          <Eye size={14} /> Ver exemplo
        </Link>
        <span className={styles.editHint}>Dentro do exemplo: &quot;Adicionar aos meus roteiros&quot; para editar uma cópia.</span>
      </div>
    </article>
  );

  return (
    <main className="gt-page">
      <div className="gt-container">
        
        {/* Cabeçalho Bento */}
        <header className={styles.header}>
          <div>
            <span className={styles.headerBadge}>
              <Compass size={14} /> Painel de Roteiros
            </span>
            <h1 className="gt-title">{loggedOut ? 'Roteiros de Exemplo' : 'Meus Roteiros'}</h1>
            <p className="gt-subtitle">
              {loggedOut
                ? 'Veja como fica um pacote montado no GarimpaTrip. Entre com sua conta Google para criar o seu.'
                : 'Organize seus roteiros, planeje o orçamento e guarde achados nas 11 áreas do pacote.'}
            </p>
          </div>
          {!loggedOut && (
            <div className={styles.quotaPill}>
              <span className={styles.quotaNumber}>{isAdmin ? `${activeCount}` : `${activeCount} / ${maxTrips ?? 5}`}</span>
              <span className={styles.quotaText}>{isAdmin ? 'viagens ativas (sem limite)' : 'viagens ativas'}</span>
            </div>
          )}
        </header>

        {error && (
          <div className="gt-error" style={{ margin: '1rem 0', display: 'flex', alignItems: 'center', gap: '0.5rem' }}>
            <AlertCircle size={18} />
            <span>{error}</span>
          </div>
        )}
        {ok && (
          <div className="gt-success" style={{ margin: '1rem 0', display: 'flex', alignItems: 'center', gap: '0.5rem' }}>
            <CheckCircle2 size={18} />
            <span>{ok}</span>
          </div>
        )}

        {/* Formulário Novo Bento com Autocomplete */}
        <section className={styles.createCard}>
          <div className={styles.cardHeader}>
            <div className={styles.cardIconBox}>
              <Plane size={20} />
            </div>
            <div>
              <h2 className={styles.cardTitle}>Planejar Nova Viagem</h2>
              <p className={styles.cardSubtitle}>
                Escolha o destino pelo buscador para preenchimento automático de IATA e sugestões.
              </p>
            </div>
          </div>

          {loggedOut && ( /* R6d */
            <div className={styles.loginOverlay}>
              <span>Entre com sua conta Google para criar o seu próprio roteiro.</span>
              <button type="button" className="gt-btn gt-btn-dark gt-btn-sm" onClick={signIn}>
                <UserIcon size={14} /> Entrar com Google
              </button>
            </div>
          )}
          <fieldset disabled={loggedOut} className={`${styles.formFieldset} ${loggedOut ? styles.formLocked : ''}`}>
          <form onSubmit={create} className={styles.formContainer}>
            {/* Linha 1: Nome da Viagem */}
            <div className={styles.fullWidth}>
              <label className="gt-label">
                Nome do Roteiro (opcional)
                <input
                  className="gt-input"
                  value={form.title}
                  maxLength={150}
                  onChange={(e) => setForm({ ...form, title: e.target.value })}
                  placeholder="Ex.: Férias na Costa Rica, Mochilão Europa..."
                />
              </label>
            </div>

            {/* Linha 2: Origem e Destino com AUTOCOMPLETE */}
            <div className={styles.autocompleteRow}>
              <div className={styles.autocompleteCol}>
                <AutocompleteInput
                  id="origin-input"
                  label="Origem de Partida"
                  value={form.origin}
                  onChange={(val) => setForm((prev) => ({ ...prev, origin: val }))}
                  placeholder="De onde você sai? (ex.: São Paulo)"
                  required
                  icon={<Plane size={16} />}
                />
              </div>

              <div className={styles.autocompleteCol}>
                <AutocompleteInput
                  id="destination-input"
                  label="Destino Desejado"
                  value={form.destination}
                  onChange={(val) => setForm((prev) => ({ ...prev, destination: val }))}
                  placeholder="Para onde quer ir? (ex.: San José, Costa Rica)"
                  required
                  icon={<MapPin size={16} />}
                />
              </div>
            </div>

            {/* Linha 3: Datas, Viajantes e Orçamento */}
            <div className={styles.detailsGrid}>
              <label className="gt-label">
                <span className={styles.labelWithIcon}><Calendar size={13} /> Data de Ida</span>
                <input
                  className="gt-input"
                  type="date"
                  value={form.start}
                  onChange={(e) => setForm({ ...form, start: e.target.value })}
                />
              </label>

              <label className="gt-label">
                <span className={styles.labelWithIcon}><Calendar size={13} /> Data de Volta</span>
                <input
                  className="gt-input"
                  type="date"
                  value={form.end}
                  onChange={(e) => setForm({ ...form, end: e.target.value })}
                />
              </label>

              <label className="gt-label">
                <span className={styles.labelWithIcon}><Users size={13} /> Viajantes</span>
                <input
                  className="gt-input"
                  type="number"
                  min={1}
                  max={50}
                  value={form.travelers}
                  onChange={(e) => setForm({ ...form, travelers: e.target.value })}
                />
              </label>

              <label className="gt-label">
                <span className={styles.labelWithIcon}><Wallet size={13} /> Teto Orçamento (R$)</span>
                <input
                  className="gt-input"
                  inputMode="decimal"
                  value={form.budget}
                  onChange={(e) => setForm({ ...form, budget: e.target.value })}
                  placeholder="Ex.: 4500"
                />
              </label>
            </div>

            {/* Rodapé do Form */}
            <div className={styles.formFooter}>
              <label className={styles.checkbox}>
                <input
                  type="checkbox"
                  checked={form.flexible}
                  onChange={(e) => setForm({ ...form, flexible: e.target.checked })}
                />
                <span>Tenho flexibilidade de datas (+/- 3 dias)</span>
              </label>

              <button 
                type="submit" 
                className="gt-btn gt-btn-dark"
                disabled={submitting}
                style={{ padding: '0.75rem 1.6rem', fontSize: '0.95rem' }}
              >
                <Plus size={18} />
                <span>{submitting ? 'Criando roteiro…' : 'Criar e Começar Garimpo'}</span>
              </button>
            </div>
          </form>
          </fieldset>
        </section>

        {/* Lista de Viagens Existentes */}
        {!loggedOut && (
        <section className={styles.tripsSection}>
          <div className={styles.sectionHeader}>
            <h2 className={styles.sectionTitle}>Seus Roteiros Cadastrados</h2>
            <span className={styles.sectionCount}>{trips.length} roteiro(s)</span>
          </div>

          {loading && trips.length === 0 && (
            <p className="gt-muted" style={{ padding: '2rem 0' }}>Carregando seus roteiros…</p>
          )}

          {!loading && trips.length === 0 && (
            <div className={styles.emptyNotice}>
              <Compass size={36} color="var(--brand-amber)" style={{ marginBottom: '0.5rem' }} />
              <h3>Nenhuma viagem criada ainda</h3>
              <p>Preencha os campos acima com o seu próximo destino para começar a montar o pacote.</p>
            </div>
          )}

          <div className={styles.list}>
            {trips.map((t: Trip) => (
                <article 
                  key={t.id} 
                  className={`${styles.tripCard} ${t.status === 'arquivado' ? styles.archived : ''}`}
                >
                  <div className={styles.tripHead}>
                    <h3 className={styles.tripTitleText}>{t.title}</h3>
                    <span className={styles.statusBadge}>{STATUS_LABEL[t.status] ?? t.status}</span>
                  </div>

                  <div className={styles.routeBadge}>
                    <Plane size={15} />
                    <span>{t.origin_city}{t.origin_iata ? ` (${t.origin_iata})` : ''}</span>
                    <ArrowRight size={14} />
                    <strong>{t.destination_city}{t.destination_iata ? ` (${t.destination_iata})` : ''}</strong>
                  </div>

                  <div className={styles.tripMeta}>
                    <span>
                      📅 {t.start_date || t.end_date ? `${formatDate(t.start_date)} a ${formatDate(t.end_date)}` : 'Sem datas'}
                    </span>
                    <span>
                      👥 {t.travelers_count} {t.travelers_count === 1 ? 'viajante' : 'viajantes'}
                    </span>
                    <span>
                      💰 Teto: {Number(t.budget_limit) > 0 ? formatBRL(t.budget_limit) : 'Livre'}
                    </span>
                  </div>

                  <div className={styles.tripActions}>
                    <Link href={`/package?trip=${t.id}`} className="gt-btn gt-btn-dark gt-btn-sm" style={{ fontWeight: 600 }}>
                      <Briefcase size={14} /> Abrir pacote
                    </Link>
                    <span className={styles.editHint}>Nome, datas, viajantes e teto: edite no pacote.</span>
                    <span style={{ flex: 1 }} />
                    {isAdmin && ( /* R6d: só a administradora */
                      <button
                        type="button"
                        className="gt-btn gt-btn-sm"
                        onClick={() => toggleSample(t)}
                        title={t.is_sample ? 'Tirar dos roteiros de exemplo' : 'Publicar como roteiro de exemplo'}>
                        <Star size={14} fill={t.is_sample ? 'currentColor' : 'none'} />
                        <span>{t.is_sample ? 'Exemplo publicado' : 'Publicar como exemplo'}</span>
                      </button>
                    )}
                    <button
                      type="button"
                      className="gt-btn gt-btn-danger gt-btn-sm"
                      onClick={() => remove(t)}
                      aria-label="Excluir viagem"
                      title="Excluir viagem"
                    >
                      <Trash2 size={14} />
                    </button>
                  </div>
                </article>
            ))}
          </div>
        </section>
        )}

        {/* R6d: pacotes de exemplo (não contam no limite de 5) */}
        {samples.length > 0 && (
          <section className={styles.tripsSection}>
            <div className={styles.sectionHeader}>
              <h2 className={styles.sectionTitle}>Roteiros de exemplo</h2>
              <span className={styles.sectionCount}>{samples.length} exemplo(s)</span>
            </div>
            <div className={styles.list}>{samples.map(sampleCard)}</div>
          </section>
        )}
        {loggedOut && !loading && samples.length === 0 && (
          <p className="gt-muted" style={{ padding: '1.5rem 0' }}>Os roteiros de exemplo ainda estão sendo montados.</p>
        )}

      </div>
    </main>
  );
}
