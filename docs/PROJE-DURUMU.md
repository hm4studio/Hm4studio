# HM4 Studio — Proje durumu

Son güncelleme: 29 Kasım 2026. Yeni bir sohbette Claude'a "docs/PROJE-DURUMU.md dosyasını oku, kaldığımız yerden devam edelim" demeniz yeterli.

## Sistem nerede, ne ile yapıldı

- **Kod:** github.com/Hm4studio/hm4studio (sizin GitHub hesabınız)
- **Sunucu:** Hostinger VPS (Ubuntu 24.04), www.hm4studio.com. Sunucu depoyu 5 dakikada bir kendisi çeker.
  - Hemen güncellemek için VPS Web konsolunda: `bash /opt/hm4studio/deploy/guncelle.sh --zorla`
  - Site açılmazsa kayıtlar: `cd /opt/hm4studio/deploy && docker compose --env-file ../.env logs site --tail 40`
- **Teknik:** Node 22, ek paket yok, veritabanı `node:sqlite`. Ayarlar sunucudaki `.env` dosyasında (örnek: `.env.example`).
- **Çalışma kuralları:**
  - Tasarım değişikliği önce görsel olarak gösterilir, onaydan sonra canlıya alınır.
  - Önce ayrı dalda çalışılır, sonra main'e alınır.
  - Hata ve güvenlik düzeltmeleri doğrudan gönderilebilir.
  - Şifre ve anahtarlar sohbete yazılmaz.

## Bitenler (canlıda)

- **Site:** portfolyo (Instagram'dan içe aktarma ve etiketlerle), teklif formu, SEO şehir sayfaları
- **Çift paneli:** galeri ve favoriler, fotoğraf seçimi, albüm tasarım onayı, video, sözleşme, plan
- **Admin paneli:** Bugün, talepler, takvim, çiftler, siparişler, editör, görevler, rapor, ayarlar. Ayrıca bildirimler, Telegram asistanı ve PWA (ana ekran uygulaması)
- **Albüm kataloğu** (Editör › Albüm kataloğu):
  - Tedarikçi kataloğundaki 55 model, renkleri ve ebatlarıyla yüklü.
  - Admin model ekleyip silebilir; ad, fotoğraf, renk (kumaş fotoğrafıyla), ebat, aktif/pasif, fiyat farkı ve kapak düzenini değiştirebilir.
  - Çift panelde Albüm sekmesinde model, renk ve boy seçer. Kapak yazısı (isimler ve tarih) kendiliğinden dolar ve değiştirilebilir. Seçim siparişe işlenir, admine bildirim gider. Tasarım başlayınca seçim kilitlenir.
- **Masamda gör (AR):**
  - Çiftin seçtiği kumaş, boy, kapak yazısı ve kendi fotoğrafıyla 3D albüm anında üretilir: iPhone için USDZ, Android için GLB.
  - 54 modelin kapak tasarımı `src/data/kapak-tasarim.json` dosyasında.
  - Ana ekran uygulamasında AR, Safari'de açılır; iOS'ta uygulama içinden açılan AR'da kapatma düğmesi olmuyor.
  - Test sayfası: www.hm4studio.com/ar/deneme.html
- **Albümler ekranı** (soldaki menü › Albümler, `/admin/album`):
  - Bütün albüm işleri kart kart: durum (Yarım, Düzeltme istendi, Çift onayında, Onaylandı, Baskıda, Başlanmadı, Tamamlandı), kapak, kaldığı yaprak.
  - "Yeni albüm": çiftten başla ya da **boş proje** (çiftsiz). Boş projede fotoğrafların küçük ve ekran boyu kopyası sunucuya gider, taslak otomatik kaydedilir (tablolar `album_projects`, `project_photos`; dosyalar `private/projects/`).
  - Boş projede baskı alırken orijinaller bu cihazda değilse klasör seçtirilir, dosya adı/seri numarasından eşleştirilir.
  - Yaprak kaydetme: bilgisayarda klasör seçilip çiftin adıyla alt klasöre yazılır; iPad'de paylaşım menüsü › "Dosyalara Kaydet".

## Yarım kalanlar / sıradakiler

1. **Albüm kapakları:** tedarikçiden düz kapak tasarım dosyaları istenecek. Gelirse AR kapakları birebir yapılacak; şu an katalog fotoğraflarına bakılarak yaklaşık çizildi.
2. **Instagram bağlantısı:** Meta'da uygulama açılıp sunucu `.env` dosyasına `INSTAGRAM_APP_ID` ve `INSTAGRAM_APP_SECRET` girilecek.
3. **Admin paneli yeni tasarım (bento):** taslaklar `docs/taslaklar/` klasöründe. Kullanıcı "sonra bakalım, bu kadar büyük değişim kafa karıştırıyor" dedi. Uygulanırsa parça parça, önce Bugün ekranıyla başlanacak.
   - Sadeleştirme önerisi (sade-*.jpg): menü 5 madde (Bugün, Talepler, Takvim, Çiftler, Stüdyo); Siparişler çift sayfasına, görevler "Yapılacaklar" listesine taşınır.
4. **Önceden konuşulanlar:** sunucu dışı yedekleme (Google Drive), KVKK metni ve WhatsApp açık rızası, admin için Telegram ile iki adımlı giriş, sistemi diğer fotoğrafçılara sunma.

## Video: ayıklama ve kurgu

- **Ayıklama aracı:** `araclar/hm4-ayikla`. Mac mini'de `~/HM4/hm4-ayikla` konumunda kurulu ve Claude uygulamasına bağlı; MacBook Pro'da da kurulu.
  - Kurulum: Node.js LTS, `brew install ffmpeg`, sonra `node ~/HM4/hm4-ayikla/cli.js --kur`. Claude'u Cmd+Q ile kapatıp açın.
- **Premiere bağlantısı:** "MCP for Adobe Premiere Pro" Mac mini'de çalışıyor (Premiere 26.5).
- **Kurgu kuralları:** hesaptaki "hm4-kurgu" becerisinde. Türler: nişan, dış çekim, düğün hikayesi, kına.
- **Yasemin & Kemal kına:**
  - Ayıklama bitti: 39 klipten 102 seçme çıktı, sınıflara ayrıldı ve Premiere projesine 7 sekans olarak aktarıldı.
  - Proje: `/Volumes/Ana Arşiv/hm4studio Arşiv/2026/yasemiin & Kemal/yasemin kemal/yaseminkemal.prproj`
  - Sırada: şarkı proje klasörüne konacak, sonra kurgu.
- **Sinem kına:** ayıklama ve kaba kurgu v2 bitti. Legendary ve Hileli şarkılarının birleştirmesi, dosya `sinem kına` klasörüne konunca yapılacak.

## Araçlar

- `araclar/ar-model/`: AR albüm şablonunu üreten Python dosyaları (`tmpl.py` → `src/data/ar-album.json`).
