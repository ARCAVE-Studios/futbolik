/**
 * Yasal metinler: KVKK Aydınlatma Metni ve İletişim bilgisi.
 * Kayıt penceresinden (onay kutusu) ve Profil sekmesinden açılır.
 */
import { useEffect, type ReactNode } from 'react';
import { CONTACT_EMAIL } from '../lib/legal';

export type LegalDoc = 'kvkk' | 'iletisim';

const TITLE: Record<LegalDoc, string> = {
  kvkk: 'KVKK Aydınlatma Metni',
  iletisim: 'İletişim',
};

export function LegalModal({ doc, onClose }: { doc: LegalDoc; onClose: () => void }) {
  useEffect(() => {
    const esc = (e: KeyboardEvent) => { if (e.key === 'Escape') { e.stopPropagation(); onClose(); } };
    document.addEventListener('keydown', esc, true);
    return () => document.removeEventListener('keydown', esc, true);
  }, [onClose]);
  return (
    <div className="modal-back legal-back" onClick={(e) => { e.stopPropagation(); onClose(); }}>
      <div className="modal legal-modal" role="dialog" aria-modal="true" aria-label={TITLE[doc]} onClick={(e) => e.stopPropagation()} data-testid={`legal-${doc}`}>
        <div className="auth-head">
          <h3>{TITLE[doc]}</h3>
          <button type="button" className="auth-x" aria-label="Kapat" onClick={onClose}>×</button>
        </div>
        <div className="legal-body">{doc === 'kvkk' ? <KvkkText /> : <ContactText />}</div>
        <button type="button" className="btn primary auth-submit" onClick={onClose}>Tamam</button>
      </div>
    </div>
  );
}

const Mail = () => <a href={`mailto:${CONTACT_EMAIL}`}>{CONTACT_EMAIL}</a>;

function H({ children }: { children: ReactNode }) { return <h4>{children}</h4>; }

function KvkkText() {
  return (
    <>
      <p className="muted small">Son güncelleme: 18 Aralık 2026</p>
      <p>
        6698 sayılı Kişisel Verilerin Korunması Kanunu (“KVKK”) uyarınca, <b>Futbolik</b> uygulamasını kullanırken
        kişisel verilerinin nasıl işlendiğini açıklamak isteriz. Veri sorumlusu <b>ARCAVE Studios</b>’tur.
      </p>

      <H>1. İşlenen kişisel veriler</H>
      <ul>
        <li><b>Kimlik ve iletişim:</b> e-posta adresi, görünen ad / takma ad. Google ile girişte Google’ın paylaştığı ad ve e-posta.</li>
        <li><b>Hesap güvenliği:</b> şifren. Şifren bizim tarafımızdan açık metin olarak tutulmaz; kimlik doğrulama hizmeti tarafından tek yönlü şifrelenmiş (hash) olarak saklanır ve kimse tarafından görülemez.</li>
        <li><b>Oyun verileri:</b> skorlar, liderlik tablosu kayıtları, düello/maç geçmişi, seçtiğin avatar ve takım, oyun içi altın, elmas, joker ve satın alınan kozmetikler.</li>
        <li><b>Teknik veriler:</b> oturum anahtarları, cihazda saklanan oyun ayarları (ses, tanıtım görüldü bilgisi vb.).</li>
      </ul>
      <p>Konum, rehber, fotoğraf gibi veriler toplanmaz. Hesap açmadan misafir olarak oynarsan verilerin yalnızca kendi cihazında tutulur.</p>

      <H>2. İşleme amaçları</H>
      <ul>
        <li>Hesabını oluşturmak, giriş yapmanı ve şifre sıfırlamanı sağlamak,</li>
        <li>Skorlarını liderlik tablolarında görünen adınla göstermek, çevrimiçi düello ve eşleşme hizmetini sunmak,</li>
        <li>Oyun içi ekonomi (altın, elmas, mağaza) ve ilerlemeni hesabına bağlı tutmak,</li>
        <li>Hile ve kötüye kullanımı önlemek, hizmet güvenliğini sağlamak, taleplerini yanıtlamak.</li>
      </ul>

      <H>3. Hukuki sebepler</H>
      <p>
        Verilerin KVKK m. 5/2-c (bir sözleşmenin kurulması veya ifasıyla doğrudan ilgili olması), m. 5/2-ç (hukuki
        yükümlülüğün yerine getirilmesi) ve m. 5/2-f (temel hak ve özgürlüklerine zarar vermemek kaydıyla meşru
        menfaatimiz) hukuki sebeplerine dayanılarak, elektronik ortamda otomatik yollarla işlenir.
      </p>

      <H>4. Aktarım</H>
      <p>
        Veriler; uygulamanın çalışması için kullandığımız altyapı sağlayıcılarıyla (veri tabanı ve kimlik doğrulama:
        Supabase; barındırma: Vercel; Google ile giriş seçersen: Google) yalnızca hizmetin sunulması amacıyla paylaşılır.
        Bu sağlayıcıların sunucuları yurt dışında bulunabileceğinden aktarım, KVKK m. 9’da öngörülen güvenceler
        çerçevesinde yapılır. Yasal zorunluluk hâlinde yetkili kamu kurumlarıyla paylaşılabilir. Verilerin satılmaz
        ve reklam amacıyla üçüncü kişilerle paylaşılmaz.
      </p>
      <p>
        <b>Görünen adın ve skorların</b> liderlik tablolarında ve maçlarda diğer oyunculara görünür. E-posta adresin
        hiçbir oyuncuya gösterilmez.
      </p>

      <H>5. Ticari elektronik ileti</H>
      <p>
        Futbolik sana kampanya, reklam veya pazarlama amaçlı e-posta / SMS göndermez. İleride böyle bir ileti
        göndermek istersek önceden ayrıca açık onayını alır, her iletide kolayca reddetme (abonelikten çıkma)
        imkânı sunarız. Hesap doğrulama ve şifre sıfırlama e-postaları ticari ileti değildir.
      </p>

      <H>6. Saklama süresi</H>
      <p>
        Veriler hesabın açık olduğu sürece saklanır. Hesabının silinmesini istersen verilerin, yasal saklama
        yükümlülükleri saklı kalmak kaydıyla silinir veya anonim hâle getirilir.
      </p>

      <H>7. Hakların (KVKK m. 11)</H>
      <p>
        Kişisel verilerinin işlenip işlenmediğini öğrenme, işlenmişse bilgi talep etme, işleme amacını ve amacına uygun
        kullanılıp kullanılmadığını öğrenme, aktarıldığı üçüncü kişileri bilme, eksik veya yanlış işlenmişse
        düzeltilmesini, silinmesini ya da yok edilmesini isteme, bu işlemlerin aktarılan kişilere bildirilmesini
        isteme, münhasıran otomatik sistemlerle analiz sonucu aleyhine bir sonuç çıkmasına itiraz etme ve kanuna
        aykırı işleme nedeniyle zarara uğrarsan zararın giderilmesini talep etme haklarına sahipsin.
      </p>
      <p>
        Taleplerini hesabına kayıtlı e-posta adresinden <Mail /> adresine yazarak iletebilirsin. Başvurular en geç
        30 gün içinde ücretsiz olarak sonuçlandırılır.
      </p>
    </>
  );
}

function ContactText() {
  return (
    <>
      <p>Soru, öneri, hata bildirimi, hesap silme ve KVKK başvuruların için bize yazabilirsin:</p>
      <p className="legal-contact"><Mail /></p>
      <p className="muted small">Futbolik · ARCAVE Studios. Genellikle birkaç iş günü içinde yanıt veririz.</p>
    </>
  );
}
