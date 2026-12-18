'use client';
// Área 8 (Câmbio & Moedas). Etapa 3d: até 3 cards de cotação comercial:
// real x dólar, real x moeda local e moeda local x dólar.
// As cotações chegam prontas do PackageClient (uma única busca por página).
import React from 'react';
import styles from '@/styles/Package.module.css';
import { currencyName, formatMoney, formatRateBRL } from '@/lib/currency';
import type { RatesState } from '@/hooks/useRates';
import { EXCHANGERATE_API_CREDIT_URL } from '@/lib/thirdPartyUrls/externalUrls';

interface Props {
  rates: RatesState;
  /** moeda local do destino (null = Brasil ou não identificada) */
  local: string | null;
  /** cidade/país para a frase de abertura */
  placeName?: string;
  domestic?: boolean;
}

const capital = (s: string) => s.charAt(0).toUpperCase() + s.slice(1);

export function CurrencyRates({ rates, local, placeName, domestic }: Props) {
  if (rates.loading) return <p className="gt-muted">Buscando cotações…</p>;

  const usd = rates.rates.USD ?? null;
  const loc = local && local !== 'USD' ? rates.rates[local] ?? null : null;
  const locPerUsd = usd && loc ? usd / loc : null;
  const showLocal = Boolean(local && local !== 'USD');

  return (
    <div>
      {!domestic && (
        <p className={styles.fxIntro}>
          {local ? (
            <>
              {placeName ? <>Em <strong>{placeName}</strong> a moeda é </> : <>A moeda do destino é </>}
              <strong>{currencyName(local)} ({local})</strong>. Você pode digitar os valores em real,
              {showLocal ? <> em dólar ou em {currencyName(local)}</> : <> ou em dólar</>}: o Garimpa converte para real e soma no orçamento.
            </>
          ) : (
            <>Não identificamos a moeda do destino. Você pode digitar os valores em real ou em dólar: o Garimpa converte para real.</>
          )}
        </p>
      )}
      <div className={styles.rates}>
        <div className={styles.rate}>
          <span>Dólar (USD)</span>
          <strong>{formatRateBRL(usd)}</strong>
          <small className={styles.rateSub}>US$ 1 em reais</small>
        </div>
        {showLocal && local && (
          <>
            <div className={styles.rate}>
              <span>{capital(currencyName(local))} ({local})</span>
              <strong>{formatRateBRL(loc)}</strong>
              <small className={styles.rateSub}>1 {local} em reais</small>
            </div>
            <div className={styles.rate}>
              <span>Dólar em {local}</span>
              <strong>{locPerUsd ? formatMoney(locPerUsd, local) : '—'}</strong>
              <small className={styles.rateSub}>US$ 1 em {local}</small>
            </div>
          </>
        )}
      </div>
      <p className={styles.rateDate}>
        Cotação comercial{rates.updatedAt ? `, atualizada em ${rates.updatedAt}` : ''}. Dólar turismo, casa de câmbio e compras no cartão costumam sair mais caros.
        {(rates.source === 'exchangerate-api' || rates.source === 'misto') && (
          <> <a href={EXCHANGERATE_API_CREDIT_URL} target="_blank" rel="noopener noreferrer">Rates By Exchange Rate API</a></>
        )}
      </p>
    </div>
  );
}
