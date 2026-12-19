# StakeGate · web
Next.js App Router, TypeScript, Viem, Recharts, Lucide, Tailwind. This folder is independent of contracts/ and gateway/.

## Çalıştırma
Node 22.13+ ve npm kullanın. Windows'ta web/start-web.cmd ilk açılışta .env.local oluşturur, paketleri yükler, testleri çalıştırır ve http://localhost:3000 üzerinde Next.js başlatır. İlk kurulum için internet gerekir. Alternatif olarak web klasöründe:

```sh
npm install
npm test
npm run typecheck
npm run build
npm run dev
```

.env.example dosyasını .env.local olarak kopyalayın. NEXT_PUBLIC_CONTRACT_ADDRESS değerine ekip arkadaşının Monad Testnet üzerinde yayınladığı kontratın adresini yazıp sunucuyu yeniden başlatın. NEXT_PUBLIC_ alanları herkese açıktır. Gizli anahtar veya özel RPC anahtarı eklemeyin. Yalnızca test MON kullanın.

## Git
Bu paketi klonlanmış pekby/StakeGate reposunda web/ olarak kullanın. feat/frontend dalına geçin. Önce npm install ile web/package-lock.json oluşturun. GitHub CI npm ci çalıştırdığı için kilit dosyasını da commit edin. .env.local ve node_modules Git'e girmez.

## Gateway sözleşmesi
Varsayılan http://127.0.0.1:8787. Origin http://localhost:3000 için GET, POST, OPTIONS, Authorization ve Content-Type izinleri gerekiyor. Eşleme lib/api.ts ve lib/model.ts içinde.

- POST /api/auth/challenge {address} → {message, nonce?}. Sunucunun ürettiği mesaj EIP-191 ile cüzdanda imzalanır.
- POST /api/auth/verify {address, message, signature, nonce?} → {token}. Token yalnızca sekme belleğinde saklanır.
- GET /api/status → {available, nextRecoveryAt?}. nextRecoveryAt Unix saniye, milisaniye veya ISO tarih olabilir. retryAfterMs da desteklenir.
- GET /api/balance, /api/profile, /api/report için ?address=0x... ve Authorization: Bearer <token>. Ağırlıklar 1, 2, 5. Üst sayaçlar seçilen hesabın bu ekranda yaptığı manuel istekleri sayar. 401 yeniden giriş, 402 kefalet, 429 kapasite sınırı.
- Zincir 10143. getBond(address) → (amountWei, startTime, unlockTime), getCapacity(address) → uint256. deposit() ve withdraw() doğrudan cüzdan üzerinden. Kapanan API iade için gerekli değildir. RPC ve cüzdan açık kalmalıdır.

## Demo
1. Injected wallet ile bağlanıp Sign in to API seçin. Depozitosuz bir sorguda 402'yi gösterin.
2. 0.05 MON yatırın. /api/report ile 5 birimi tüketin. Tekrar göndererek 429'u, 15 s sonra yenilenmeyi gösterin. Kalan süreler zincir saatine göre tahmin edilir.
3. Wallets alanına ilk satırda referans, ardından 2, 5 veya 10 farklı bölünmüş test adresi girin. Örneğin 0.10 MON ve 5 × 0.02 MON. Tüm yatırımlar aynı 45 saniyelik erişim penceresinde aktif olmalı. Virgülle ayrılmış adresler NEXT_PUBLIC_EXPERIMENT_WALLETS ile de verilebilir. Run experiment yalnızca okuma ve API sorgusu yapar, para yatırmaz.
4. Zincir kotası karşılaştırması için imza gerekmez. Gerçek API sayıları için önce her cüzdanı aynı sekmede seçip API oturumu açın. Cüzdanı uygulamadan ayırmayın. Her iki gruba en fazla 20 bakiye sorgusu gönderilir. Deney öncesi boş kotayla başlayın ve süre bitimine en az 15 s bırakın. İmzalar yoksa API sonuçları boş kalır.
5. Gateway'i kapatın. 60. saniyede orijinal hesapla Withdraw seçin ve explorer bağlantısını gösterin. API'yi kapatırken Next.js sunucusunu açık tutun.

Bu arayüz cüzdanları fonlamaz ve özel anahtar istemez. Test ağı demo yazılımıdır.
