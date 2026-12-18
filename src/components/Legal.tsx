/**
 * Yasal metinler: Kullanım Koşulları, Gizlilik Politikası, KVKK Aydınlatma Metni ve İletişim.
 * Kayıt penceresinden (onay kutusu), Profil sekmesinden ve ?yasal=<doc> bağlantısıyla açılır.
 */
import { useEffect, type ReactNode } from 'react';
import { CONTACT_EMAIL } from '../lib/legal';

export type LegalDoc = 'kosullar' | 'gizlilik' | 'kvkk' | 'iletisim';

export const LEGAL_DOCS: readonly LegalDoc[] = ['kosullar', 'gizlilik', 'kvkk', 'iletisim'];

const TITLE: Record<LegalDoc, string> = {
  kosullar: 'Kullanım Koşulları',
  gizlilik: 'Gizlilik Politikası',
  kvkk: 'KVKK Aydınlatma Metni',
  iletisim: 'İletişim',
};

const BODY: Record<LegalDoc, () => JSX.Element> = {
  kosullar: TermsText,
  gizlilik: PrivacyText,
  kvkk: KvkkText,
  iletisim: ContactText,
};

/** Paylaşılabilir bağlantıdan (?yasal=gizlilik) açılacak metni okur; mağaza listelemeleri bu adresi kullanır. */
export function legalDocFromUrl(): LegalDoc | null {
  try {
    const v = new URLSearchParams(window.location.search).get('yasal');
    return v && (LEGAL_DOCS as readonly string[]).includes(v) ? (v as LegalDoc) : null;
  } catch { return null; }
}

export function LegalModal({ doc, onClose }: { doc: LegalDoc; onClose: () => void }) {
  const Body = BODY[doc];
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
        <div className="legal-body"><Body /></div>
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

function TermsText() {
  return (
    <>
      <p className="muted small">Son güncelleme: 18 Aralık 2026</p>
      <p>
        Bu Kullanım Koşulları, <b>ARCAVE Studios</b> (“biz”) tarafından sunulan <b>Futbolik</b> uygulamasını ve
        web sitesini (“Uygulama”) kullanan herkes (“sen”) için geçerlidir. Uygulamayı kullanarak veya hesap
        oluşturarak bu koşulları kabul etmiş olursun. Kabul etmiyorsan lütfen Uygulamayı kullanma.
      </p>

      <H>1. Hizmet</H>
      <p>
        Futbolik; futbol bilgisi üzerine tek oyunculu, aynı cihazda ve çevrimiçi oynanan bilgi ve tahmin oyunları
        sunar. Uygulama ücretsizdir. Modları, içerikleri ve özellikleri önceden haber vermeden değiştirebilir,
        ekleyebilir veya kaldırabiliriz.
      </p>

      <H>2. Hesap</H>
      <ul>
        <li>Hesap açmadan misafir olarak oynayabilirsin. Çevrimiçi modlar, liderlik tabloları ve hesaba bağlı ilerleme için e-posta ya da Google ile hesap açman gerekir.</li>
        <li>Hesap açmak için en az <b>13 yaşında</b> olmalısın. 18 yaşından küçüksen Uygulamayı velinin bilgisi ve izniyle kullanmalısın.</li>
        <li>Verdiğin bilgilerin doğru olmasından ve şifrenin gizli kalmasından sen sorumlusun. Hesabının izinsiz kullanıldığını fark edersen bize hemen yaz.</li>
        <li>Her kişi yalnızca bir hesap kullanmalıdır. Hesaplar devredilemez, satılamaz.</li>
      </ul>

      <H>3. Görünen ad ve davranış kuralları</H>
      <p>Aşağıdakiler yasaktır:</p>
      <ul>
        <li>Küfürlü, hakaret içeren, ırkçı, cinsiyetçi, nefret söylemi barındıran, müstehcen ya da başkasını taklit eden görünen ad kullanmak,</li>
        <li>Hile yapmak: otomatik araç (bot, script), Uygulamanın kodunu değiştirmek, açıkları kullanmak veya skorları, altın/elmas miktarlarını sahte yollarla artırmak,</li>
        <li>Çevrimiçi maçları kasıtlı olarak manipüle etmek (ör. aynı kişinin birden fazla hesapla kendi kendine maç yapması),</li>
        <li>Diğer oyuncuları taciz etmek, rahatsız etmek veya Uygulamanın çalışmasını bozmaya çalışmak,</li>
        <li>Uygulamayı yasalara aykırı bir amaçla kullanmak.</li>
      </ul>
      <p>
        Bu kurallara uymayan görünen adları değiştirebilir, skorları liderlik tablolarından kaldırabilir, hesabı
        geçici ya da kalıcı olarak askıya alabilir veya kapatabiliriz.
      </p>

      <H>4. Oyun içi altın, elmas, joker ve kozmetikler</H>
      <p>
        Altın, elmas, jokerler ve mağazadaki avatar, çerçeve, rozet gibi öğeler yalnızca oyun içinde kullanılan
        sanal öğelerdir. Gerçek para değeri yoktur; paraya çevrilemez, iade edilemez, başka hesaba aktarılamaz.
        Şu anda Uygulamada gerçek parayla satın alma yoktur. Oyun dengesini korumak için kazanma miktarlarını ve
        fiyatları değiştirebilir, hatayla veya hileyle kazanılmış öğeleri geri alabiliriz.
      </p>

      <H>5. Fikri mülkiyet</H>
      <p>
        Futbolik adı ve logosu, Uygulamanın tasarımı, kodu, oyun kurguları, soru ve bulmaca derlemeleri, avatarlar ve
        diğer görseller ARCAVE Studios’a aittir veya lisanslıdır. Uygulamayı yalnızca kişisel ve ticari olmayan
        amaçla kullanabilirsin; izin almadan kopyalayamaz, çoğaltamaz, satamaz veya türev ürün oluşturamazsın.
      </p>
      <p>
        Uygulamada geçen futbolcu, kulüp, lig ve turnuva adları yalnızca bilgi amacıyla kullanılır; ilgili kişi ve
        kuruluşlar Futbolik ile bağlantılı değildir ve Uygulamayı desteklediği anlamına gelmez. Futbol verileri
        kamuya açık kaynaklardan derlenmiştir.
      </p>

      <H>6. Sorumluluğun sınırlandırılması</H>
      <ul>
        <li>Uygulama “olduğu gibi” sunulur. Kesintisiz veya hatasız çalışacağını garanti etmeyiz; bakım, güncelleme veya teknik sorunlar nedeniyle erişim geçici olarak durabilir.</li>
        <li>İstatistik ve sorulardaki bilgileri dikkatle derleriz, ancak tamamen doğru ve güncel olduğunu garanti edemeyiz. Hatalı gördüğün bir bilgiyi bize bildirebilirsin.</li>
        <li>Bağlantı kopması, cihaz sorunları veya üçüncü taraf hizmetlerdeki (barındırma, kimlik doğrulama) kesintiler nedeniyle yaşanan maç, skor ya da oyun içi öğe kayıplarından sorumlu değiliz.</li>
        <li>Yasaların izin verdiği ölçüde, Uygulamanın kullanımından doğan dolaylı zararlardan sorumluluk kabul etmeyiz. Bu madde, kanunen sınırlandırılamayan sorumluluklarımızı etkilemez.</li>
      </ul>

      <H>7. Hesabın silinmesi ve sona erme</H>
      <p>
        Hesabını dilediğin zaman Profil sekmesindeki “Hesabımı Sil” düğmesiyle hemen silebilirsin; hesabın, skorların,
        oyun içi öğelerin ve profil bilgilerin kalıcı olarak silinir. Dilersen kayıtlı e-posta adresinden <Mail />
        adresine “hesabımı silin” diye de yazabilirsin; bu talep en geç 30 gün içinde yerine getirilir. Silinen hesap ve içindeki sanal öğeler geri
        getirilemez. Bu koşulları ciddi biçimde ihlal eden hesapları kapatma hakkımız saklıdır.
      </p>

      <H>8. Kişisel veriler</H>
      <p>
        Kişisel verilerinin nasıl işlendiği <b>Gizlilik Politikası</b> ve <b>KVKK Aydınlatma Metni</b>’nde
        açıklanmıştır. Her ikisine de Profil sekmesinden ulaşabilirsin.
      </p>

      <H>9. Değişiklikler</H>
      <p>
        Bu koşulları zaman zaman güncelleyebiliriz. Önemli değişiklikleri Uygulama içinde duyururuz. Güncellemeden
        sonra Uygulamayı kullanmaya devam etmen, yeni koşulları kabul ettiğin anlamına gelir.
      </p>

      <H>10. Uygulanacak hukuk ve iletişim</H>
      <p>
        Bu koşullar Türkiye Cumhuriyeti hukukuna tabidir. Uyuşmazlıklarda, tüketici mevzuatından doğan hakların
        saklı kalmak kaydıyla Türkiye Cumhuriyeti mahkemeleri ve icra daireleri yetkilidir. Her türlü soru için: <Mail />
      </p>
    </>
  );
}

function PrivacyText() {
  return (
    <>
      <p className="muted small">Son güncelleme: 18 Aralık 2026</p>
      <p>
        Bu Gizlilik Politikası, <b>ARCAVE Studios</b> tarafından geliştirilen <b>Futbolik</b> uygulamasını ve web
        sitesini kullanırken hangi verileri topladığımızı, neden topladığımızı, nerede sakladığımızı ve
        haklarını açıklar. Türkiye’deki kullanıcılar için ayrıca <b>KVKK Aydınlatma Metni</b> geçerlidir.
      </p>

      <H>1. Topladığımız veriler</H>
      <p><b>Hesap açarsan:</b></p>
      <ul>
        <li><b>E-posta adresi</b>: giriş, hesap doğrulama ve şifre sıfırlama için.</li>
        <li><b>Görünen ad (takma ad)</b>: liderlik tablolarında ve maçlarda diğer oyunculara gösterilir.</li>
        <li><b>Google hesap bilgisi</b> (Google ile girersen): Google’ın paylaştığı ad, e-posta adresi ve hesap kimliği. Google şifren bize hiçbir zaman ulaşmaz.</li>
        <li><b>Şifre</b> (e-posta ile kayıtta): yalnızca tek yönlü şifrelenmiş (hash) hâliyle saklanır; kimse göremez.</li>
        <li><b>Oyun istatistikleri</b>: skorlar, seriler, liderlik tablosu kayıtları, çevrimiçi maç sonuçları.</li>
        <li><b>Profil ve oyun içi veriler</b>: seçtiğin avatar ve takım, altın, elmas, joker sayıları, satın aldığın kozmetikler, tanıtımı görüp görmediğin.</li>
      </ul>
      <p><b>Herkes için (misafir dahil):</b> ayarlar, misafir skorları ve oyun geçmişi yalnızca <b>kendi cihazında</b> (tarayıcı depolaması) tutulur, sunucularımıza gönderilmez.</p>
      <p>
        <b>Toplamadıklarımız:</b> konum, rehber, fotoğraf, mikrofon, kamera, reklam kimliği. Uygulamada reklam,
        reklam takibi veya üçüncü taraf analiz aracı yoktur.
      </p>

      <H>2. Verileri ne için kullanıyoruz</H>
      <ul>
        <li>Hesabını oluşturmak ve giriş yapmanı sağlamak,</li>
        <li>Çevrimiçi maçları, eşleşmeyi ve liderlik tablolarını çalıştırmak,</li>
        <li>İlerlemeni ve oyun içi öğelerini hesabında saklamak, cihaz değiştirsen de kaybolmamasını sağlamak,</li>
        <li>Hileyi ve kötüye kullanımı önlemek, destek taleplerini yanıtlamak.</li>
      </ul>
      <p>Verilerini reklam, profilleme veya pazarlama için kullanmayız ve satmayız.</p>

      <H>3. Nerede saklanıyor</H>
      <p>
        Hesap ve oyun verileri <b>Supabase</b> (veri tabanı ve kimlik doğrulama hizmeti) üzerinde saklanır. Uygulama
        <b> Vercel</b> üzerinde barındırılır. Bu sağlayıcıların sunucuları yurt dışında olabilir; veriler aktarım
        sırasında şifrelenir (HTTPS) ve veri tabanındaki satır düzeyi güvenlik kuralları sayesinde her oyuncu
        yalnızca kendi özel verisine erişebilir.
      </p>

      <H>4. Paylaşım</H>
      <p>
        Verilerin <b>üçüncü taraflarla paylaşılmaz</b>. Tek istisnalar: hizmeti bizim adımıza çalıştıran altyapı
        sağlayıcıları (Supabase, Vercel; Google ile girişi seçersen Google) ve yasal zorunluluk hâlinde yetkili
        makamlar. Diğer oyuncular yalnızca <b>görünen adını, avatarını, takımını ve skorlarını</b> görür;
        e-posta adresin hiçbir oyuncuya gösterilmez.
      </p>

      <H>5. Saklama süresi ve hesap silme</H>
      <p>
        Verilerin hesabın açık olduğu sürece saklanır. Hesabını ve tüm verilerini Profil sekmesindeki “Hesabımı Sil”
        düğmesiyle hemen silebilir ya da kayıtlı e-posta adresinden <Mail /> adresine yazabilirsin; e-postayla gelen
        talepler en geç 30 gün içinde yerine getirilir. Cihazındaki
        misafir verilerini tarayıcı verilerini temizleyerek veya Profil sekmesindeki “Temizle” ile silebilirsin.
      </p>

      <H>6. Çocuklar</H>
      <p>
        Hesap açmak için en az 13 yaşında olmak gerekir. 13 yaşından küçük çocuklardan bilerek kişisel veri
        toplamayız; böyle bir hesap fark edersek sileriz. Bu durumu fark eden veliler bize yazabilir.
      </p>

      <H>7. Hakların</H>
      <p>
        Verilerine erişme, düzeltme, silme, işlemeye itiraz etme ve verilerinin bir kopyasını isteme hakkın vardır.
        Türkiye’deki kullanıcıların KVKK m. 11 kapsamındaki hakları KVKK Aydınlatma Metni’nde ayrıntılıdır.
        Taleplerin için: <Mail />
      </p>

      <H>8. Değişiklikler</H>
      <p>
        Bu politikayı güncelleyebiliriz; tarih yukarıda yazar. Önemli değişiklikleri Uygulama içinde duyururuz.
      </p>

      <H>9. İletişim</H>
      <p>Veri sorumlusu: ARCAVE Studios · <Mail /></p>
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
