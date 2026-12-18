'use client';
// R6: fusos horários da origem e do destino, no topo da Área 1 (Calendário).
import { useEffect, useState } from 'react';
import { clockIn, differenceSentence, tzOffsetMinutes, utcLabel } from '@/lib/timezones';
import styles from '@/styles/Package.module.css';

export function TimeZones({
  originName,
  originTz,
  destName,
  destTz,
}: {
  originName: string;
  originTz: string | null;
  destName: string;
  destTz: string | null;
}) {
  const [now, setNow] = useState<Date | null>(null);
  useEffect(() => {
    setNow(new Date());
    const t = window.setInterval(() => setNow(new Date()), 30000);
    return () => window.clearInterval(t);
  }, []);
  if (!destTz || !now) return null;

  const destOff = tzOffsetMinutes(destTz, now);
  const destClock = clockIn(destTz, now);
  const originOff = originTz ? tzOffsetMinutes(originTz, now) : null;
  const originClock = originTz ? clockIn(originTz, now) : null;
  if (destOff === null || !destClock) return null;

  return (
    <div className={styles.timezones}>
      <span className={styles.tzIcon} aria-hidden>🕒</span>
      {originClock && originOff !== null && (
        <span>
          <b>{originName}</b> {originClock.weekday} {originClock.time} <small>({utcLabel(originOff)})</small>
        </span>
      )}
      <span>
        <b>{destName}</b> {destClock.weekday} {destClock.time} <small>({utcLabel(destOff)})</small>
      </span>
      {originOff !== null && <span className={styles.tzDiff}>{differenceSentence(destName, originName, destOff, originOff)}</span>}
      <span className={styles.tzNote}>Os horários do calendário são os do destino.</span>
    </div>
  );
}
