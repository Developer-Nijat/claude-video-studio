# Claude Video Studio

![Claude Video Studio demo](docs/media/demo.gif)

**[Claude Code](https://claude.com/claude-code) ilə danışaraq idarə etdiyiniz, tam lokal işləyən video montaj studiyası.**
Claude rejissor və montajçı rolunu oynayır, real işi isə FFmpeg, Whisper və Remotion üzərində qurulmuş `studio` CLI görür. Videolarınız kompüterinizdən çıxmır, orijinal fayllara toxunulmur və hər montaj yoxlanıla bilən bir JSON planıdır.

> Generativ AI video yoxdur. Studiya real görüntüləri montaj edir: kəsmə, altyazı, səs, rəng, overlay, motion graphics və keyfiyyət yoxlaması (QC).

[English README](README.md)

## Nələr edə bilir

| Sahə | Nümunələr |
|---|---|
| Analiz | Metadata, səhnə keçidləri, sükut, qara kadrlar, səs səviyyəsi, hər klip üçün bir kontakt vərəqi |
| Montaj | Kəsmə, hissələri saxlamaq, keçidlərlə birləşdirmə, sürət, crop, fade, 16:9 <-> 9:16 formata salma (üzü və ya hərəkəti izləyən smart crop da daxil), kəsimləri musiqinin ritminə uyğunlaşdırma |
| Nitq | Lokal Whisper transkripsiyası (azərbaycan, ingilis, rus və ~100 dil), altyazı düzəlişi, qlossari, altyazını videoya yazmaq və ya ayrıca trek kimi əlavə etmək, söz-söz animasiyalı altyazılar (highlight, pop, karaoke, reveal) |
| AI seçim | Highlight-lar, uzun videodan Shorts, transkript və səhnələrə görə hekayə montajı |
| Səs | EBU R128 səs normallaşdırması, nitq zamanı musiqinin avtomatik səsini azaltmaq, səs təmizləmə presetləri, ritm (beat) analizi, hər kəsimə avtomatik qoyulan səs effektləri, ssenariyə uyğunlaşdırılan səsləndirmə |
| Görünüş | Rəng korreksiyası, LUT, səs-küyün təmizlənməsi, stabilizasiya, film effekti |
| Overlay | Loqo, su nişanı, mətn, bölgələri bulanıqlaşdırmaq |
| Motion graphics | Remotion ilə başlıqlar, kinetik mətn, lower third, qrafiklər, telefon və brauzer çərçivəli tətbiq promo səhnələri, kliklərə avtomatik zoom, bir kompozisiyadan bir neçə dildə (az / en / ru) versiya, layihəyə xas brend dəsti, dizaynlı thumbnail-lar |
| Tətbiq çəkilişi | Playwright ilə ssenarili veb ekran yazısı, süni kursorla, istəyə görə kadr-kadr dəqiq 60 fps və 4K (`tools/web-recorder`); Android cihaz / emulyator yazısı təmiz status bar və toxunuş jurnalı ilə (`studio record-app`), macOS-da iOS simulyatoru |
| Kinematik səhnələr | Çəkilişinizi göstərən 3D noutbuk, telefon, planşet və monitorlar, qatlara ayrılan interfeyslər, 3D loqolar, real hərəkət bulanıqlığı və fokus dərinliyi, canlı fonlar, kameranın ekranın içinə girməsi |
| Hekayə və data | Personajlı izahedici videolar, birbaşa Excel-dən reytinq yarışı, xətt qrafiki və xəritə, yazılan kod və terminal səhnələri, kamera hərəkətinə çevrilən fotolar |
| Çəkiliş üçün lokal AI | Yaşıl fon olmadan fonun silinməsi, insanın arxasında mətn, əşyanı izləyən yazılar, axıcı slow motion, böyütmə; hamısı öz kompüterinizdə |
| Film musiqisi | Tempi, gərginliyi və zərbələri səhnələri izləyən sintez olunmuş musiqi (`studio music`) |
| Veb bannerlər | HTML səhifədən saytlar üçün dövrəli video bannerlər: 2x aydın mətn, dil versiyaları, poster şəkli, əvvəl / sonra vərəqi (`tools/web-banner`) |
| Eksport | YouTube 1080p / 4K, Shorts / Reels / TikTok, kvadrat, ProRes, WebM; GPU enkoderləri (NVENC, QSV) avtomatik seçilir |
| QC | Texniki yoxlamalar, qara kadr, donmuş görüntü və sükut skanı, hər kəsimdə kadrlarla yoxlama paketi; izləyici yoxlamaları: oxuma sürəti, mətn ölçüsü, kontrast, TikTok / Reels / Shorts safe zone-ları, ritm (temp) |

## Necə işləyir

Hər montaj bu ardıcıllıqla gedir: **plan -> yoxlama -> preview -> təsdiq -> render**. Final render üçün açıq təsdiq tələb olunur. Nəticələr avtomatik versiyalanır (`_v2`, `_v3`), heç nə üzərinə yazılmır. Təhlükəsizlik hook-u Claude-un orijinal fayllara yazmasının qarşısını alır.

## Tələblər

- [Claude Code](https://claude.com/claude-code)
- [FFmpeg](https://ffmpeg.org/download.html) + FFprobe ("full" build), `PATH`-də olmalıdır
- [uv](https://docs.astral.sh/uv/) 0.11+ (Python 3.13-ü özü quraşdırır)
- [Node.js](https://nodejs.org/) 20+ (yalnız motion graphics və veb çəkilişləri üçün)
- Android SDK platform-tools (`adb`) istəyə bağlıdır: yalnız Android tətbiq çəkilişi üçün
- NVIDIA GPU istəyə bağlıdır: hər şey CPU-da da işləyir, sadəcə daha yavaş

Windows, macOS və Linux dəstəklənir.

## Quraşdırma

```bash
git clone https://github.com/Developer-Nijat/claude-video-studio.git
cd claude-video-studio
uv sync
uv run studio doctor
cd remotion && npm install && cd ..              # istəyə bağlı: motion graphics
cd tools/web-recorder && npm install && cd ../.. # istəyə bağlı: veb tətbiq çəkilişi
```

İlk transkripsiya Whisper modelini (~1.5 GB) yükləyir. Ətraflı: [`docs/INSTALLATION.md`](docs/INSTALLATION.md).

## Sürətli başlanğıc

Videonu `input/videos/` qovluğuna qoyun, bu qovluqda Claude Code-u açın və adi dillə yazın:

```
> input/videos/sefer.mp4 videosunu analiz et
> ilk 3 saniyəni və 1:10 ətrafındakı titrək hissəni kəs, azərbaycanca altyazılı 9:16 Short düzəlt
> əvvələ 4 saniyəlik "Dağlarda həftəsonu" başlığı əlavə et
```

Azərbaycan dilində transkripsiya üçün Claude `--language az` istifadə edir (qısa kliplər bəzən türkcə kimi tanınır).

## Lisenziya

Layihə [MIT lisenziyası](LICENSE) ilə paylaşılır. Üçüncü tərəf alətlərinin öz lisenziyaları var: **[Remotion](https://www.remotion.dev/license) fərdlər və 3 nəfərə qədər şirkətlər üçün pulsuzdur**, daha böyük şirkətlər motion graphics hissəsi üçün Remotion lisenziyası almalıdır. Yalnız hüququnuz olan görüntüləri yükləyin və montaj edin.
