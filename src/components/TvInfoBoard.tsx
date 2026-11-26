import { useMemo } from 'react';
import { Images, Megaphone, Palette, ScanFace, Trophy } from 'lucide-react';
import type { DisplayItem, NewsItem } from '../types/attendance';
import { TelkomselByuLogo } from './TelkomselByuLogo';

const DAY_NAMES = ['', 'Senin', 'Selasa', 'Rabu', 'Kamis', 'Jumat', 'Sabtu', 'Minggu'];
const BOARD_SLIDE_MS = 15000;

interface SlidePhoto {
  id: string;
  url: string;
  title: string;
  caption: string;
}

interface TvInfoBoardProps {
  now: Date;
  time: string;
  date: string;
  schoolName: string;
  logoUrl: string;
  /** Lama berada di papan info (ms), dipakai untuk rotasi slide tanpa timer tambahan. */
  idleMs: number;
  newsItems: NewsItem[];
  displayItems: DisplayItem[];
  slidePhotos: SlidePhoto[];
  theme?: 'light' | 'blue';
  onWake: () => void;
}

/** Jam, tanggal & hari (1=Senin) versi Asia/Jakarta. */
function jakartaParts(d: Date) {
  const parts = new Intl.DateTimeFormat('en-GB', {
    timeZone: 'Asia/Jakarta',
    year: 'numeric',
    month: '2-digit',
    day: '2-digit',
    hour: '2-digit',
    minute: '2-digit',
    hour12: false,
    weekday: 'short',
  }).formatToParts(d);
  const get = (t: string) => parts.find((p) => p.type === t)?.value ?? '';
  const dow = ['Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat', 'Sun'].indexOf(get('weekday')) + 1;
  return {
    dateKey: `${get('year')}-${get('month')}-${get('day')}`,
    hm: `${get('hour').replace('24', '00')}:${get('minute')}`,
    dow,
  };
}

function pick<T>(list: T[], ms: number, every: number): T | undefined {
  return list.length ? list[Math.floor(ms / every) % list.length] : undefined;
}

function Empty({ children }: { children: React.ReactNode }) {
  return <p className="tvb-empty">{children}</p>;
}

export function TvInfoBoard({
  now,
  time,
  date,
  schoolName,
  logoUrl,
  idleMs,
  newsItems,
  displayItems,
  slidePhotos,
  theme = 'light',
  onWake,
}: TvInfoBoardProps) {
  const jk = jakartaParts(now);
  const t = now.getTime();

  const data = useMemo(() => {
    const visible = displayItems.filter((d) => d.active && d.status === 'approved');
    return {
      schedule: visible
        .filter((d) => d.kind === 'schedule' && d.dayOfWeek === jk.dow)
        .sort((a, b) => a.startTime.localeCompare(b.startTime)),
      agenda: visible
        .filter((d) => d.kind === 'agenda' && d.eventDate >= jk.dateKey)
        .sort((a, b) => a.eventDate.localeCompare(b.eventDate) || a.startTime.localeCompare(b.startTime))
        .slice(0, 3),
      achievements: visible.filter((d) => d.kind === 'achievement').sort((a, b) => a.order - b.order),
      sponsors: visible.filter((d) => d.kind === 'sponsor' && d.imageUrl).sort((a, b) => a.order - b.order),
      news: newsItems.filter((n) => n.active).sort((a, b) => a.order - b.order),
    };
  }, [displayItems, newsItems, jk.dow, jk.dateKey]);

  const showcase = slidePhotos;
  const slides = showcase.length > 0 ? 3 : 2;
  const slide = Math.floor(idleMs / BOARD_SLIDE_MS) % slides;
  const cycle = Math.floor(idleMs / (BOARD_SLIDE_MS * slides));

  const newsA = data.news.length ? data.news[(cycle * 2) % data.news.length] : undefined;
  const newsB = data.news.length ? data.news[(cycle * 2 + 1) % data.news.length] : undefined;
  const achievement = pick(data.achievements, t, 8000);
  const sponsor = pick(data.sponsors, t, 6000);
  const photo = pick(showcase, idleMs, 7000);

  // Tampilkan maks 5 baris jadwal di sekitar jam sekarang
  const nowIdx = data.schedule.findIndex((s) => s.startTime <= jk.hm && jk.hm < s.endTime);
  const nextIdx = nowIdx >= 0 ? nowIdx : data.schedule.findIndex((s) => s.startTime > jk.hm);
  const anchor = nextIdx >= 0 ? nextIdx : Math.max(0, data.schedule.length - 1);
  const start = Math.max(0, Math.min(anchor - 1, data.schedule.length - 5));
  const scheduleRows = data.schedule.slice(start, start + 5);
  const currentId = nowIdx >= 0 ? data.schedule[nowIdx].id : null;

  const agendaList = (
    <ul className="tvb-agenda">
      {data.agenda.map((a) => {
        const d = new Date(`${a.eventDate}T00:00:00`);
        return (
          <li key={a.id}>
            <span className="tvb-date">
              <b>{a.eventDate.slice(8, 10)}</b>
              <small>{d.toLocaleDateString('id-ID', { month: 'short' }).replace('.', '')}</small>
            </span>
            <span className="tvb-agenda-t">
              {a.title}
              {a.startTime && <small>{a.startTime} WIB</small>}
            </span>
          </li>
        );
      })}
    </ul>
  );

  const sponsorBox = (vertical: boolean) =>
    sponsor ? (
      <img key={sponsor.id} src={sponsor.imageUrl} alt={sponsor.title} className={`tvb-spon-img ${vertical ? 'v' : ''}`} />
    ) : (
      <div className="tvb-spon-fallback">
        <TelkomselByuLogo size="lg" />
      </div>
    );

  return (
    <div className={`tvb theme-${theme}`} onClick={onWake} role="presentation">
      <div className="tvb-blobs" aria-hidden="true" />
      <div className="tvb-stage">
        <header className="tvb-glass tvb-head">
          <div className="tvb-logo">
            <img src={logoUrl} alt="" />
          </div>
          <h1>{schoolName.toUpperCase()}</h1>
          <div className="tvb-cam">
            <ScanFace /> Kamera aktif · hadapkan wajah untuk absen
          </div>
          <div className="tvb-clock">
            <b>{time}</b>
            <small>{date}</small>
          </div>
        </header>

        <div className="tvb-slides">
          {/* ---------- Slide 1: Jadwal + Pengumuman + Agenda + Prestasi ---------- */}
          {slide === 0 && (
            <div className="tvb-s1 tvb-fade" key="s1">
              <section className="tvb-glass tvb-sched">
                <h2>
                  Jadwal Hari Ini <span>·</span> {DAY_NAMES[jk.dow] || ''}
                </h2>
                {scheduleRows.length ? (
                  <table>
                    <thead>
                      <tr>
                        <th>Waktu</th>
                        <th>Mata Pelajaran</th>
                      </tr>
                    </thead>
                    <tbody>
                      {scheduleRows.map((r) => (
                        <tr key={r.id} className={r.id === currentId ? 'now' : ''}>
                          <td>
                            {r.startTime} - {r.endTime}
                          </td>
                          <td>{r.title}</td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                ) : (
                  <Empty>Belum ada jadwal untuk hari {DAY_NAMES[jk.dow] || 'ini'}.</Empty>
                )}
              </section>

              <div className="tvb-col">
                <section className="tvb-glass tvb-card">
                  <h3>
                    Pengumuman <Megaphone />
                  </h3>
                  {newsA ? (
                    <>
                      <p className="tvb-big">{newsA.title}</p>
                      <p className="tvb-sub">{newsA.content}</p>
                    </>
                  ) : (
                    <Empty>Belum ada pengumuman.</Empty>
                  )}
                </section>
                <section className="tvb-glass tvb-card">
                  <h3>Agenda Terdekat</h3>
                  {data.agenda.length ? agendaList : <Empty>Belum ada agenda.</Empty>}
                </section>
              </div>

              <section className="tvb-glass tvb-card tvb-prest">
                <h3 className="accent">
                  Prestasi <Trophy />
                </h3>
                {achievement ? (
                  <>
                    <div className="tvb-photo">
                      {achievement.imageUrl ? <img src={achievement.imageUrl} alt="" /> : <Trophy />}
                    </div>
                    <p className="tvb-big">{achievement.title}</p>
                    <p className="tvb-sub">
                      {[achievement.body, achievement.eventDate && new Date(`${achievement.eventDate}T00:00:00`).toLocaleDateString('id-ID', { day: 'numeric', month: 'long', year: 'numeric' })]
                        .filter(Boolean)
                        .join(' · ')}
                    </p>
                  </>
                ) : (
                  <Empty>Belum ada data prestasi.</Empty>
                )}
              </section>

              <section className="tvb-glass tvb-sponbar">
                <small>Sponsor</small>
                {sponsorBox(false)}
              </section>
            </div>
          )}

          {/* ---------- Slide 2: Pengumuman besar + Agenda + Sponsor ---------- */}
          {slide === 1 && (
            <div className="tvb-s2 tvb-fade" key="s2">
              <section className="tvb-glass tvb-card tvb-news">
                <h2>
                  Pengumuman <Megaphone />
                </h2>
                {newsB ? (
                  <>
                    <p className="tvb-huge">{newsB.title}</p>
                    <p className="tvb-lead">{newsB.content}</p>
                  </>
                ) : (
                  <Empty>Belum ada pengumuman. Tambahkan di Halaman Admin → Kelola Berita.</Empty>
                )}
              </section>
              <section className="tvb-glass tvb-card tvb-agenda-lg">
                <h3 className="center">Agenda Terdekat</h3>
                {data.agenda.length ? agendaList : <Empty>Belum ada agenda.</Empty>}
              </section>
              <section className="tvb-glass tvb-card tvb-sponv">
                <small>Sponsor</small>
                {sponsorBox(true)}
              </section>
            </div>
          )}

          {/* ---------- Slide 3: Karya siswa & dokumentasi ---------- */}
          {slide === 2 && photo && (
            <div className="tvb-s3 tvb-fade" key="s3">
              <section className="tvb-glass tvb-show">
                <img key={photo.id} src={photo.url} alt={photo.title} />
              </section>
              <section className="tvb-glass tvb-card tvb-show-info">
                <h3 className="accent">
                  {photo.caption.startsWith('Karya siswa') ? (
                    <>
                      Karya Siswa <Palette />
                    </>
                  ) : (
                    <>
                      Dokumentasi <Images />
                    </>
                  )}
                </h3>
                <p className="tvb-huge">{photo.title}</p>
                {photo.caption && <p className="tvb-lead">{photo.caption.replace(/^Karya siswa · /, '')}</p>}
                <div className="tvb-show-spon">
                  <small>Didukung oleh</small>
                  {sponsorBox(false)}
                </div>
              </section>
            </div>
          )}
        </div>

        <div className="tvb-dots" aria-hidden="true">
          {Array.from({ length: slides }, (_, i) => (
            <i key={i} className={i === slide ? 'on' : ''} />
          ))}
        </div>
      </div>
    </div>
  );
}
