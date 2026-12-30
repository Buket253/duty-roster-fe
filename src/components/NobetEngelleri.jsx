import { useState } from 'react';
import api from '../api/client.js';
import { GUNLER, ayGunSayisi, donemBaslik, gunNo, haftaninGunu, haftaSonuMu } from '../utils.js';

/** Gün kısıtı türleri: ekrandaki adı ve kısa açıklaması. */
const TURLER = {
  nobet: {
    ad: 'Nöbet yazılamaz',
    // Takvimde ve rozetlerde günün yanında görünen işaret. Renk tek başına
    // yetmiyordu: iki tür yan yana durduğunda hangi günün hangi kategoriye
    // eklendiği ancak üzerine gelinince anlaşılıyordu.
    isaret: 'N',
    aciklama: 'Gündüze yazılabilir, nöbete yazılmaz (ör. eşi nöbette)',
    varsayilanNot: 'Eşi nöbette',
  },
  'tum-gun': {
    ad: 'Hiç çalışmaz (X)',
    isaret: 'X',
    aciklama: 'O gün ne nöbet ne gündüz; izin sayılmaz',
    varsayilanNot: '',
  },
};

const turuOf = (b) => b.kind ?? 'nobet';

/**
 * Kişiye özel gün kısıtları. İzin değildir, puantajda izin günü sayılmaz:
 *  - Nöbet yazılamaz : kişi o gün gündüze gelebilir, nöbet alamaz (ör. eşi nöbette).
 *  - Hiç çalışmaz (X): o gün ne nöbet ne gündüz alır (kâğıt listedeki "X").
 *
 * Tür ve kişi seçilir, ay takviminde günlere tıklanır; her tıklama anında
 * kaydedilir. Aynı türle işaretli güne tıklamak işareti kaldırır, öteki türle
 * işaretli güne tıklamak türünü değiştirir.
 * Liste varsa sunucu kural kontrolünü yeniden çalıştırır, o gün zaten nöbete
 * yazılmış kişinin ataması uyarıyla işaretlenir.
 */
export default function NobetEngelleri({ veri, unitId, onGuncellendi }) {
  const { year, month } = veri;
  const engeller = veri.dutyBlocks ?? [];

  const [kisi, setKisi] = useState('');
  const [tur, setTur] = useState('nobet');
  const [not, setNot] = useState(TURLER.nobet.varsayilanNot);
  const [mesgul, setMesgul] = useState('');
  const [hata, setHata] = useState('');

  // "Nöbet yazılamaz" yalnızca nöbet alabilenler için anlamlı; "hiç çalışmaz"
  // herkese uygulanabilir.
  const kisiler = (veri.employees ?? []).filter(
    (e) => tur === 'tum-gun' || (e.canTakeDuty !== false && e.staffType !== 'sadece-gunduz')
  );

  const gunSayisi = ayGunSayisi(year, month);
  const bosluk = haftaninGunu(year, month, 1);
  const gunIso = (gun) =>
    `${year}-${String(month).padStart(2, '0')}-${String(gun).padStart(2, '0')}`;

  const kisininEngeli = (gun) =>
    engeller.find((b) => b.employee === kisi && gunNo(b.date) === gun);

  const degistir = async (gun) => {
    if (!kisi) return;
    setMesgul(String(gun));
    setHata('');
    try {
      const mevcut = kisininEngeli(gun);
      onGuncellendi(
        mevcut && (mevcut.kind ?? 'nobet') === tur
          ? await api.removeDutyBlock(mevcut._id)
          : await api.addDutyBlocks(unitId, year, month, {
              employee: kisi,
              dates: [gunIso(gun)],
              note: not,
              kind: tur,
            })
      );
    } catch (e) {
      setHata(e.message);
    } finally {
      setMesgul('');
    }
  };

  const sil = async (b) => {
    setMesgul(b._id);
    setHata('');
    try {
      onGuncellendi(await api.removeDutyBlock(b._id));
    } catch (e) {
      setHata(e.message);
    } finally {
      setMesgul('');
    }
  };

  // Özet: kişi başına günler, ay sırasıyla.
  const kisiye = new Map();
  for (const b of [...engeller].sort((x, y) => String(x.date).localeCompare(String(y.date)))) {
    if (!kisiye.has(b.employee)) kisiye.set(b.employee, []);
    kisiye.get(b.employee).push(b);
  }

  /**
   * Tabloda her satır bir kişi+tür: hangi günün hangi kategoriye eklendiği tek
   * bakışta görünsün. Önceden tek satırda karışık duruyor, türü yalnızca rozet
   * rengi ve üzerine gelince çıkan ipucu anlatıyordu.
   */
  const satirlar = [];
  for (const [id, liste] of kisiye) {
    for (const t of Object.keys(TURLER)) {
      const o = liste.filter((b) => turuOf(b) === t);
      if (o.length) satirlar.push({ id, tur: t, liste: o });
    }
  }
  const adi = (id) => veri.employees.find((e) => e.employee === id)?.name ?? '—';

  return (
    <section className="card" style={{ marginTop: 16 }}>
      <div className="card-head">
        <h2>Nöbet yazılamaz ve çalışmayacak günler</h2>
        <span className="muted">
          İzin sayılmaz. Otomatik taslak bu günlere uyar. —{' '}
          <span className="mono">N</span> nöbet yazılamaz, <span className="mono">X</span> hiç çalışmaz
        </span>
      </div>

      <div className="card-pad engel-duzen">
        <div className="engel-form">
          <div className="field">
            <span className="field-etiket">Tür</span>
            <div className="engel-tur" role="radiogroup" aria-label="Kısıt türü">
              {Object.entries(TURLER).map(([k, t]) => (
                <label key={k} className={`engel-tur-secenek${tur === k ? ' secili' : ''}`}>
                  <input
                    type="radio"
                    name="engel-tur"
                    value={k}
                    checked={tur === k}
                    onChange={() => {
                      setTur(k);
                      setNot(t.varsayilanNot);
                    }}
                  />
                  <span>
                    <strong>{t.ad}</strong>
                    <span className="muted">{t.aciklama}</span>
                  </span>
                </label>
              ))}
            </div>
          </div>
          <div className="field">
            <label htmlFor="engel-kisi">Personel</label>
            <select
              id="engel-kisi"
              className="select"
              value={kisi}
              onChange={(e) => setKisi(e.target.value)}
            >
              <option value="">— Personel seçin —</option>
              {kisiler.map((e) => (
                <option key={e.employee} value={e.employee}>
                  {e.name}
                  {kisiye.has(e.employee) ? ` (${kisiye.get(e.employee).length} gün)` : ''}
                </option>
              ))}
            </select>
          </div>
          <div className="field">
            <label htmlFor="engel-not">Sebep (isteğe bağlı)</label>
            <input
              id="engel-not"
              className="input"
              value={not}
              onChange={(e) => setNot(e.target.value)}
              placeholder={tur === 'nobet' ? 'Eşi nöbette' : 'ör. kişisel'}
            />
          </div>
          <p className="muted" style={{ margin: 0 }}>
            {kisi
              ? `${donemBaslik(year, month)} takviminde günlere tıklayın; tekrar tıklamak kaldırır.`
              : 'Önce personeli seçin, sonra takvimde günleri işaretleyin.'}
          </p>
        </div>

        <div className={`engel-takvim${kisi ? '' : ' pasif'}`} aria-disabled={!kisi}>
          {GUNLER.map((g) => (
            <div key={g} className="takvim-gun-adi">{g}</div>
          ))}
          {Array.from({ length: bosluk }, (_, i) => <div key={`bos-${i}`} />)}
          {Array.from({ length: gunSayisi }, (_, i) => {
            const gun = i + 1;
            const engel = kisi ? kisininEngeli(gun) : null;
            const engelTuru = engel ? engel.kind ?? 'nobet' : null;
            return (
              <button
                key={gun}
                type="button"
                className={`engel-gun${engel ? ` secili tur-${engelTuru}` : ''}${haftaSonuMu(year, month, gun) ? ' hafta-sonu' : ''}`}
                disabled={!kisi || mesgul !== ''}
                aria-pressed={Boolean(engel)}
                title={
                  engel
                    ? engelTuru === tur
                      ? `${TURLER[engelTuru].ad} — kaldırmak için tıklayın`
                      : `${TURLER[engelTuru].ad} — “${TURLER[tur].ad}” yapmak için tıklayın`
                    : `${TURLER[tur].ad} olarak işaretle`
                }
                onClick={() => degistir(gun)}
              >
                {mesgul === String(gun) ? (
                  <span className="donen" aria-label="Kaydediliyor" />
                ) : engelTuru ? (
                  <>
                    {gun} <span className="engel-isaret">{TURLER[engelTuru].isaret}</span>
                  </>
                ) : (
                  gun
                )}
              </button>
            );
          })}
        </div>
      </div>

      {hata && (
        <div className="alert alert-danger" style={{ margin: '0 18px 14px' }}>{hata}</div>
      )}

      {satirlar.length > 0 && (
        <table className="table">
          <thead>
            <tr>
              <th>Personel</th>
              <th>Tür</th>
              <th className="say">Gün</th>
              <th>Günler</th>
            </tr>
          </thead>
          <tbody>
            {satirlar.map(({ id, tur: t, liste }) => (
              <tr key={`${id}-${t}`}>
                <td style={{ whiteSpace: 'nowrap' }}>
                  <button type="button" className="btn btn-ghost btn-sm" onClick={() => setKisi(id)}>
                    {adi(id)}
                  </button>
                </td>
                <td style={{ whiteSpace: 'nowrap' }}>
                  <span className={`badge ${t === 'tum-gun' ? 'badge-danger' : 'badge-warn'}`}>
                    <span className="mono">{TURLER[t].isaret}</span> {TURLER[t].ad}
                  </span>
                </td>
                <td className="say mono">{liste.length}</td>
                <td>
                  <div className="engel-rozetler">
                    {liste.map((b) => (
                      <span
                        key={b._id}
                        className={`badge tatil-rozet ${t === 'tum-gun' ? 'badge-danger' : 'badge-warn'}`}
                        title={`${TURLER[t].ad}${b.note ? ` · ${b.note}` : ''}`}
                      >
                        <span className="mono">{gunNo(b.date)} {TURLER[t].isaret}</span>
                        {b.note && <span>· {b.note}</span>}
                        <button
                          type="button"
                          aria-label={`${gunNo(b.date)}. günü kaldır`}
                          disabled={mesgul === b._id}
                          onClick={() => sil(b)}
                        >
                          ×
                        </button>
                      </span>
                    ))}
                  </div>
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      )}
    </section>
  );
}
