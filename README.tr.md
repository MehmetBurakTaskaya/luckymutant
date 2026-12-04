# Luckymutant

**Mutasyonlar rastlantıyla mı ortaya çıkar, yoksa hücre onlara ihtiyaç duyduğu için mi?** Birkaç hücreden başlatılan paralel bakteri kültürleri büyütülür ve üç hipotez altında seçici besiyerine ekilir: mutasyonlar büyüme sırasında kendiliğinden ortaya çıkar, mutasyonları seçici ajan indükler ya da ikisinin sizin belirlediğiniz bir karışımı geçerlidir. Hipotezleri birbirinden ayıran, dirençli koloni sayılarının ortalaması değil, kültürden kültüre ne kadar dağıldığıdır.

Salvador Luria ve Max Delbrück bu soruyu 1943'te sordu ve tek bir mutasyonu gözlemeden yanıtladı; geliştirdikleri **dalgalanma testi** bugün hâlâ mutasyon hızı ölçmenin standart yolu — antibiyotik direncinden ilaçtan kaçan kanser hücrelerine kadar. Burada testi birkaç bin kez yeniden koşturunca verdiği yanıt sağlam çıkıyor; ama herkesin alıntıladığı varyans/ortalama oranı bakteriden çok kaç tüp kurduğunuz hakkında konuşuyor ve güvenilir bir mutasyon hızı yaklaşık yüz kültür istiyor: on kültürle tahmin, gerçeğin yarısı ile neredeyse iki katı arasında herhangi bir yere düşebiliyor.

[English](README.md) | **Türkçe**

![Her şeritte kırk kültür 21 kuşak boyunca büyüyüp ekiliyor: mutasyonların büyüme sırasında ortaya çıktığı şeritte dağınık sayılar ve iki ikramiye kültürü, plakta indüklendiği şeritte neredeyse aynı sayılar](docs/media/hero.gif)

**Canlı demo: [mehmetburaktaskaya.github.io/luckymutant](https://mehmetburaktaskaya.github.io/luckymutant/)**

## Bunu neden yaptım

Dalgalanma testi, mantığı iki cümleye sığan ama plakları görmeden pek de sezgisel gelmeyen deneylerden biri. "Varyans ortalamadan büyüktür" demek kolay. Benim görmek istediğim o varyansın nereden geldiğiydi: hangi kültürün şansı yaver gitti, hangi kuşakta, ve erken gelen tek bir mutasyon komşu plaklarda üç koloni varken nasıl koloniyle dolu bir plağa dönüşüyor?

Bu sayfa kültürleri gözünüzün önünde, iki hipotez altında ve aynı tohumdan (seed) büyütüyor, simüle edilen sayıların yanına kuramsal dağılımı koyuyor. Bir de yalnızca okuduğum bir şeyi sınamama yaradı: on ya da yirmi tüpten kestirilen bir mutasyon oranı gerçeğinden ne kadar uzağa düşebilir?

## Ekranda ne var

- **Üç şerit, tek tohum.** _Kendiliğinden_: mutasyonlar büyüme sırasında, seçilimden önce ortaya çıkar (Darwinci hipotez). _İndüklenmiş_: büyüme sırasında mutant yoktur; ekilen her hücre seçici besiyerinde aynı küçük olasılıkla dirençli hale gelir (kazanılmış ya da yönlendirilmiş mutasyon hipotezi). _Sizinki_: bir sürgü, mutasyon kaynağının istediğiniz kadarını büyümeden plağa taşır. 7 numaralı kültür birinci ve üçüncü şeritte aynı mutasyonları taşır.
- **Büyüme.** Her çizgi bir mutant klondur; kendisini oluşturan bölünmeden ekim anındaki büyüklüğüne kadar, logaritmik eksende çizilir. Erken başlayan çizgiler yükseğe çıkar; çizgilerin çoğu son birkaç kuşakta başlar.
- **Plaklar.** Her kültür için bir petri plağı ve üzerindeki dirençli koloniler. Bir plağa tıklayınca o kültür izlenir: şeridin altındaki not, kolonilerin hangi kuşaktaki hangi mutasyondan geldiğini söyler.
- **Sayımlar.** Plak başına koloni sayısının ortak logaritmik eksendeki histogramı; üzerinde şeridin kendi modelinin öngördüğü dağılım ve aynı ortalamaya sahip Poisson dağılımı.
- **Öne çıkan sayı** koloni sayılarının varyans/ortalama oranıdır ve plaklar sayıldıkça güncellenir. İkramiye (jackpot) kültürleri işaretlenir: şeridinin ortancasının on katından fazla koloni taşıyan plaklar.
- **Kontrol.** Tek düğmeyle her şerit, özgün makaledeki gibi, örneklere bölünen tek bir büyük kültüre dönüşür.
- **Mutasyon oranının kestirimi.** Her şerit için $p_0$ yöntemi ve en büyük olabilirlik kestirimi, gerçek oranın yanında.
- **Tek bir deney ne kadar yanılabilir?** Bir Web Worker bütün deneyi 10, 20 ve 100 kültürle binlerce kez yineler ve iki kestiricinin saçılımını gösterir.

![Kestirici çalışması doluyor: 10, 20 ve 100 kültürle beşer bin dalgalanma deneyi](docs/media/study.gif)

## Model

### Büyüme

Bir kültür $N_0$ duyarlı hücreyle başlar ve $N_t$ hücreye ulaştığında ekilir. Bunun için $N_t - N_0$ bölünme gerekir. Her bölünme $\mu$ olasılığıyla bir dirençli yavru hücre verir; $\mu$ hücre bölünmesi başına mutasyon oranıdır. Kültür başına mutasyon sayısı bu yüzden ortalaması

$$m = \mu\,(N_t - N_0)$$

olan bir Poisson değişkenidir. Mutasyona uğrayan bölünme, bütün bölünmeler arasından eşit olasılıkla seçilir; dolayısıyla mutasyon anındaki kültür büyüklüğü $n$, $[N_0, N_t]$ aralığında tekdüze dağılır ve mutasyonların yarısı son kuşakta gerçekleşir. Klon, ilk hücresinden başlayarak saf doğum (Yule) süreciyle, yabanıl tipin $w$ katı hızla büyür; $w$ mutantların seçilim öncesindeki göreli uyum başarısıdır (fitness). Yabanıl tip $n$'den $N_t$'ye büyüdüğünde klon büyüklüğü $K$ geometrik dağılır:

$$P(K = k) = p\,(1-p)^{k-1}, \qquad p = \left(\frac{n}{N_t}\right)^{w}$$

Bu, Lea ve Coulson'ın (1949) formülasyonudur: yabanıl tip deterministik büyür, mutasyonlar rastgele gelir, klonlar rastgele büyür.

**Nasıl simüle ediliyor.** Kültür başına: mutasyon sayısı için bir Poisson çekilişi, her mutasyonun kültür büyüklüğü $n$ için bir tekdüze çekiliş, her klon için bir geometrik çekiliş. Tek tek hücreler izlenmez; bu yüzden $10^{10}$ hücrenin maliyeti $10^5$ hücreninkiyle aynıdır ve modelin kendisi dışında hiçbir yaklaştırma yapılmaz. Her kültürün büyüme, ekim ve indüksiyon için tohumdan türetilen ayrı rastgele sayı akışları vardır. Üçüncü şerit, birinci şeridin mutasyonlarını her şeritte yapılan çekilişlerle seyreltir; şeritlerin ikramiye kültürlerini paylaşmasının nedeni budur.

### Gecikme, ekim, indüksiyon

- **Fenotipik gecikme** $L$: bir klon ancak mutasyonu ekim anında en az $L$ yabanıl tip kuşağı yaşındaysa, yani $n \le 2^{-L} N_t$ ise dirençlidir.
- **Ekim**: her hücre $z$ olasılığıyla plağa ulaşır ve sayılır (ekilen pay × ekim verimi). Bir klonun kolonileri $\mathrm{Binomial}(K, z)$ dağılır.
- **İndüksiyon**: ekilen $zN_t$ duyarlı hücrenin her biri $\pi$ olasılığıyla dirençli hale gelir; sayı $\mathrm{Binomial}(zN_t, \pi)$, yani pratikte Poisson dağılır. Varsayılan olarak $\pi$, tümüyle indüklenmiş bir şeridin tümüyle kendiliğinden bir şeritle aynı sayıda koloni beklemesini sağlayacak biçimde ayarlanır.
- **Üçüncü şerit**, pay $a$ ile: büyüme sırasında $(1-a)\mu$ oranında mutasyon, plakta $a\pi$ olasılığıyla indüksiyon.
- **Kontrol**: $C$ kültürün toplam hacmine sahip, aynı yoğunlukla başlatılıp aynı yoğunluğa büyütülen ve $C$ örneğe bölünen tek bir kültür. Sayılar, kültürdeki dirençli hücrelerden yapılan bir multinom çekilişidir.

Binom ve Poisson çekilişleri her büyüklükte kesindir: ortalama 10'un altındayken ters dönüşüm, üstündeyken Hörmann'ın dönüştürülmüş ret yöntemi (BTRS, PTRS).

### Kuram

$w = 1$, $L = 0$, $z = 1$ ve $N_0 \ll N_t$ için geometrik klon büyüklüğünün tekdüze $n$ üzerinden ortalaması, $k$ büyüklüğündeki klonlara $1/(k(k+1))$ olasılığı verir; bunlardan Poisson sayıda olması Luria–Delbrück dağılımını verir. Dağılım Ma, Sandri ve Sarkar'ın (1992) yineleme bağıntısıyla hesaplanır:

$$p_0 = e^{-m}, \qquad p_n = \frac{m}{n}\sum_{i=0}^{n-1}\frac{p_i}{n-i+1}$$

Kuyruğu $P(r > n) \approx m/n$ biçimindedir; beklenen mutant sayısı ise $g$ kuşak için

$$E[r] = \mu\,N_t\,\ln\frac{N_t}{N_0} = \mu\,N_t\,g\,\ln 2$$

olur. Mutant oranı her kuşakta $\mu \ln 2$ kadar artar; indüksiyon geçerli olsaydı sabit kalırdı.

Genel ayarlarda, kültür payı $x = n/N_t$ iken gerçekleşen tek bir mutasyonun bıraktığı koloni sayısı seyreltilmiş bir geometrik değişkendir:

$$P(0 \mid x) = \frac{p(1-z)}{c}, \qquad P(j \mid x) = \frac{pz}{c^2}\,\rho^{\,j-1}, \qquad c = p + z - pz, \quad \rho = \frac{(1-p)\,z}{c}, \quad p = x^w$$

Bunun $[N_0/N_t,\ 2^{-L}]$ aralığında tekdüze $x$ üzerinden ortalaması, $\ln x$ değişkeninde Gauss–Legendre integrasyonuyla alınır ve $q_j$ elde edilir. Koloni sayıları bu durumda bileşik bir Poisson toplamıdır ve Panjer yinelemesiyle hesaplanır; yukarıdaki formül bunun $q_j = 1/(j(j+1))$ özel durumudur:

$$p_0 = e^{-\lambda(1-q_0) - \Lambda}, \qquad p_n = \frac{1}{n}\sum_{j=1}^{n} j\,(\lambda q_j + \Lambda\,\delta_{j1})\,p_{n-j}$$

Burada $\lambda = (1-a)\,\mu\,N_t\,(2^{-L} - N_0/N_t)$ ifade edilen mutasyonların, $\Lambda = a\,\pi\,z\,N_t$ indüklenen kolonilerin beklenen sayısıdır. Tablo 2.048 koloniye kadar kesindir; ötesinde eğri $\lambda\,P(\text{tek klon} \ge n)$ değerini kullanır.

### Kestiriciler

**$p_0$ yöntemi.** Bir kültürde hiç koloni olmaması, mutasyonlarından hiçbirinin plağa ulaşmaması demektir:

$$\hat m = \frac{-\ln p_0}{1 - q_0}, \qquad \hat\mu = \frac{\hat m}{N_t - N_0}$$

Kültürün tamamı ekildiğinde $q_0 = 0$ ve $\hat m = -\ln p_0$ olur. Kısmi ekimde ve ihmal edilebilir bir inokulumda $1 - q_0 = -z\ln z/(1-z)$ olur; bu, bilinen $\hat m = -\ln p_0\,(z-1)/(z \ln z)$ düzeltmesidir.

**En büyük olabilirlik.** $\hat m$, gözlenen $r_i$ sayıları için $\sum_i \ln p_{r_i}(m)$ toplamını en büyük yapan değerdir; $p_n(m)$ yinelemeden, $q_j$ ekilen paya göre hesaplanır. 512 ve üzerindeki sayılar sağdan sansürlü ("en az 512") olarak girer; bu, olabilirliği kesin, yinelemeyi kısa tutar. Plakların yarısından fazlası sansürlüyse kestirim verilmez.

İki kestirici de klasik koşulları varsayar ($w = 1$, gecikme yok, indüksiyon yok).

### Varsayılanlar

| Ayar                                  |                                                Varsayılan |
| ------------------------------------- | --------------------------------------------------------: |
| Mutasyon oranı $\mu$                  |                                  bölünme başına $10^{-8}$ |
| Aşılanan hücre sayısı $N_0$           |                                                       100 |
| Ekimdeki hücre sayısı $N_t$           |                     $2\times10^{8}$ (20,9 kuşak, $m = 2$) |
| Paralel kültür sayısı                 |                                                        40 |
| Ekilen pay $z$                        |                                                      %100 |
| Göreli uyum başarısı $w$, gecikme $L$ |                                                 1,00, yok |
| İndüksiyon olasılığı $\pi$            | kendiliğinden ortalamaya eşlenmiş ($1{,}45\times10^{-7}$) |
| Üçüncü şerit                          |                                           %50 indüklenmiş |
| Tohum                                 |                                                      1943 |

### Modelin dışarıda bıraktıkları

- Yabanıl tip deterministik büyür ve hiç durmaz: durağan faz yok, ölüm yok, her kültür tam olarak $N_t$ hücreye ulaşır. Gerçek tüplerin son hücre sayıları farklıdır ve bu ek varyans getirir.
- Yalnızca birkaç hücreyle aşılanan gerçek bir kültürün ilk bölünmeleri düzensizdir; model bunu yok sayar ve en baştaki bölünmelerden doğan bir klonun kültürün kendisinden büyük çıkmasına izin verir. İkisi de ancak gerçekçi oranlarda görülmeyecek kadar erken mutasyonlar için önem taşır.
- Klonlar üstel dağılan aralıklarla bölünür. Gerçek bölünme süreleri daha az değişkendir; bu, en küçük sayıların olasılıklarını bir miktar kaydırır. Tam eşzamanlı bölünme (1, 2, 4, 8 … hücreli klonlar) öbür uçtur.
- Mutantlar yabanıl tipi yavaşlatamayacak kadar azdır; bir mutasyon tek bir mutant yavru verir; geri mutasyon yoktur.
- Fenotipik gecikme ya hep ya hiçtir ve yabanıl tip kuşaklarıyla ölçülür.
- Ekim, hücre başına bağımsız bir çekiliştir: plakta kalabalıklaşma, ekimden sonra plakta ortaya çıkan koloniler ve hücreden hücreye değişen indüksiyon olasılığı yoktur.
- İndüklenmiş şerit, 1943'teki alternatif hipotezin en yalın halidir. Reddedilmesi, dirençli mutantların seçilimden önce var olduğunu gösterir; hiçbir mutasyonun plaktaki koşullardan etkilenmediğini göstermez. Bu soru Cairns, Overbaugh ve Miller (1988) ile yeniden açılmıştır.
- 1943 makalesinden hiçbir sayı gösterilmez. Sayfadaki her şey simülasyondur.

## Bulduklarım

Bütün sayılar `npm run measure` çıktısıdır (tohum 1943; aksi belirtilmedikçe varsayılan ayarlar).

1. **Hipotezleri ayıran ortalama değil dağılımdır; ortalama tek başına yanıltır.** Varsayılan sayfada, şerit başına 40 kültürle varyans/ortalama oranı kendiliğinden mutasyonda 22,7, indüksiyonda 1,31, yarı yarıya şeritte 3,69'dur. Üç şeridin de beklenen değeri plak başına 29,0 kolonidir. İndüklenmiş şeridin ortalaması 29,9'dur; kendiliğinden şeridin ortalaması 10,5, ortancası 4'tür, çünkü beklenen değeri 40 kültürün nadiren içerdiği ikramiye kültürleri taşır. 5.000 yinelemede 40 kendiliğinden kültürün ortalaması, beklenen değerin %88,6 oranında altında kaldı.
2. **Simülasyon yinelemeyle örtüşüyor.** $m = 2$ ile 200.000 kültürde mutantsız kültürlerin payı 0,13592 çıktı (kuram $e^{-2} = 0{,}13534$, standart hata 0,00076); 1 ile 5 arasında mutant taşıyanların payları 0,13589, 0,11271, 0,08936, 0,07192, 0,05790, yinelemeden gelen değerler ise 0,13534, 0,11278, 0,09022, 0,07180, 0,05752. Kültürlerin %0,199'unda 1.000'den fazla mutant vardı; $m/n$ kuyruk formülü %0,200 der.
3. **Kontrol, olması gerektiği gibi Poisson.** Tek kültür 40 örneğe bölündüğünde oran, kendiliğinden mutasyon altında 2.000 yinelemede ortalama 0,993 oldu (kuram 1); indüklenmiş şeritte ortalama 1,001. Aynı ayarlarla ayrı kültürlerde oranın ortancası 45,0'dı.
4. **Varyans/ortalama oranı organizmanın bir özelliği değildir.** Varsayılan ayarlarda kuramsal değeri yaklaşık 276.000'dir. 2.000 deneydeki ortancası 10 kültürle 14,4, 20 kültürle 28,1, 100 kültürle 99,5 oldu: kültür sayısı arttıkça daha nadir ikramiyelerin görünme şansı doğar. Oran "Poisson değil" demeye güvenle yeter, fazlasına yetmez.
5. **On kültür kaba bir mutasyon oranı verir.** 2.000 deneyde en büyük olabilirlik kestirimlerinin %95'i 10 kültürle gerçek oranın 0,51 ile 1,78 katı, 20 kültürle 0,66 ile 1,49 katı, 100 kültürle 0,83 ile 1,20 katı arasında kaldı. $p_0$ yöntemi 10 kültürlü deneylerin %23,8'inde kestirim veremedi (boş plak yoktu), kalanlarda aşağı yanlıydı (ortanca gerçeğin 0,80 katı); 100 kültürle 0,78 ile 1,33 arasında değişti.
6. **Bozulan varsayımlar iki yöntemi de sessizce yanıltır.** Üç kuşaklık fenotipik gecikmeyle, 100 kültürde kestirimler gerçek oranın 0,12 ($p_0$) ve 0,14 (olabilirlik) katında toplandı; bu $2^{-3}$'e yakındır. Mutantlar yabanıl tipin 0,7 katı hızla büyüdüğünde olabilirlik kestirimi 0,89'a düştü, klon büyüklüklerine hiç bakmayan $p_0$ kestirimi ise yerinden oynamadı.

Kestiricilerin düzgün çalışmasını ve modelin ders kitabındaki sonucu yeniden üretmesini bekliyordum; ikisi de öyle oldu. Burada Luria ve Delbrück'ün sonucuyla çelişen hiçbir şey yok. Beklemediğim, örneklem varyans/ortalama oranının bir sayı olarak ne kadar zayıf olduğuydu: o meşhur büyüklük, kaç tüp kurulduğuna bağlı.

## Sonuç ne söylüyor

**1943'ün vardığı sonuç ayakta.** Buradaki hiçbir şey onunla çelişmiyor. Modeldeki mutasyonlar, hücreler seçici ajanla karşılaşmadan önce, büyüme sırasında ortaya çıkıyor ve sayıların biçimi bunu her seferinde ele veriyor: koloniyle dolu bir plağın yanındaki bomboş plak, mutasyonun bir tüpte erken, diğerinde geç ya da hiç olmamasının imzasıdır. İndüksiyon bu deseni üretemez; kontrol şeridi de — tek kültürün çok sayıda örneğe bölünmesi — ekim işleminin kendisinin neredeyse hiç dağılım katmadığını gösteriyor.

Benzetimin bunun üstüne eklediği şey, testten alıntılanan sayılara dair bir uyarı.

- **Ortalama yanlış özet.** Tipik bir 40 kültürlük sette gözlenen ortalama koloni sayısı, kendi beklenen değerinin on seferin yaklaşık dokuzunda altında kalıyor; çünkü o beklenen değeri, çoğu deneyin hiç görmediği nadir ikramiye tüpleri taşıyor.
- **Varyans/ortalama oranı organizmanın değil, deneyin özelliği.** Aynı bakteri, aynı mutasyon hızı: on kültürle yaklaşık 14, yüz kültürle yaklaşık 100. "Poisson değil" demenin güvenilir yolu, ama makaleden makaleye taşınacak bir sayı olarak neredeyse anlamsız.
- **Mutasyon hızı tüp ister.** On kültür tahmini gerçeğin yarısı ile neredeyse iki katı arasında bir yere koyuyor; yüz kültür onu kabaca ±%20 bandına çekiyor.
- **Bozulan varsayım kendini duyurmaz.** Mutantlara plakta büyüyebilmeden önce üç kuşaklık gecikme verin ya da onları yabanıl tipten yavaş büyütün; her iki tahminci de kendinden emin, yanlış bir sayı döndürür.

Tek cümleyle: dalgalanma testinin, kurulduğu soruya verdiği yanıta güvenin; elinize tutuşturduğu herhangi bir sayıyı ise deneyin nasıl kurulduğuna bağlı bir büyüklük olarak görün.

## Kontroller

| Kontrol                           | Ne yapar                                                             |
| --------------------------------- | -------------------------------------------------------------------- |
| Aşılanan ve ekimdeki hücre sayısı | $N_0$ ve $N_t$; kuşak sayısı bunlardan çıkar                         |
| Paralel kültür sayısı             | 10 ile 200 arası                                                     |
| Kontrol                           | Örneklere bölünen tek bir büyük kültür                               |
| Mutasyon oranı $\mu$              | Bölünme başına $10^{-10}$ ile $10^{-6}$ arası                        |
| Göreli uyum başarısı              | Mutantların seçilim öncesi büyüme hızı, 0,5 ile 1,5 arası            |
| Fenotipik gecikme                 | 0 ile 6 kuşak arası                                                  |
| Ekilen pay                        | %1 ile %100 arası; ekim verimini de içerir                           |
| İndüksiyon                        | Kendiliğinden ortalamaya eşlenmiş ya da ekilen hücre başına olasılık |
| Üçüncü şerit                      | İndüklenen mutasyonların payı, %0 ile %100 arası                     |
| Tohum                             | Aynı tohum, aynı kültürler                                           |

Bütün durum adres satırındaki sorgu dizgisinde tutulur; "Copy link to this setup" düğmesi bağlantıyı kopyalar. Arayüz İngilizcedir.

| Tuş     | İşlev                                  |
| ------- | -------------------------------------- |
| `Space` | Oynat ya da duraklat                   |
| `[` `]` | Yavaşlat, hızlandır                    |
| `.`     | Bir kuşak ilerlet                      |
| `R`     | İnokulumdan yeniden başlat             |
| `S`     | Koloni sayımına atla                   |
| `←` `→` | Önceki ya da sonraki kültürü izle      |
| `J`     | En dolu plağı izle                     |
| `C`     | Kontrol: örneklere bölünen tek kültür  |
| `N`     | Yeni tohum                             |
| `M`     | Kestirici çalışmasını yeniden çalıştır |
| `T`     | Açık ya da koyu tema                   |
| `?`     | Kısayol listesi                        |

`prefers-reduced-motion` açıkken hiçbir şey kendiliğinden oynamaz: sayfa bitmiş sayımla açılır.

![Koyu temada bölünmüş kültür kontrolü: üç şeritte de varyans/ortalama oranı bire yakın](docs/media/control-dark.png)

## Yerelde çalıştırma

```bash
npm install
npm run dev        # geliştirme sunucusu
npm test           # modelin kurama karşı birim testleri
npm run lint       # ESLint ve Prettier
npm run build      # tip denetimi ve dist/ içine üretim derlemesi
npm run measure    # bu README'deki sayıları yazdırır
npm run capture    # görselleri yeniden kaydeder (Chrome ve ffmpeg gerekir, derlemeden sonra çalıştırın)
```

### Düzen

```
src/sim/        model: örnekleyiciler, deney, kuram, kestiriciler, çalışma; DOM yok, Node'da ve worker'da çalışır
src/ui/         canvas çizicileri, ayar paneli, URL durumu
src/worker/     kestirici çalışması için worker
tests/          src/sim için Vitest testleri
scripts/        measure.ts (README sayıları), capture.mjs (README görselleri)
```

Testler simülasyonu Monte Carlo hatası içinde kurama bağlar: örnekleyiciler kesin dağılımlarına karşı ($10^{10}$ hücreden binom çekilişleri dahil), yineleme kendi tanımına ve kapalı biçimlere karşı, $P(0) = e^{-m}$ ve küçük sayılar yinelemeye karşı, uyum başarısı, gecikme, kısmi ekim ve büyük inokulumla genel dağılım, varyans/ortalama oranı bir olan indüklenmiş şerit ve bölünmüş kontrol, $\mu N_t g \ln 2$ olarak büyüyen ortalama, girilen oranı geri veren iki kestirici, gecikme altındaki $2^{-L}$ yanlılığı ve aynı tohumun her zaman aynı deneyi vermesi.

### Yayınlama

`.github/workflows/deploy.yml`, `main` dalına yapılan her gönderimde projeyi derler ve GitHub Pages'e yayınlar. Taban yolu derleme sırasında depo adından alınır. Depo ayarlarında Pages → Source seçeneğini "GitHub Actions" yapın. Başka bir yol için elle derlemek isterseniz: `BASE_PATH=/bir/yol/ npm run build`.

## Yol haritası

- Son hücre sayıları birbirinden farklı kültürler ve bunun kestiricilere etkisi
- Daha az değişken bölünme süreleri; sınır durumu olarak Haldane'in eşzamanlı modeli
- Olabilirlik kestirimi için güven aralıkları ve iki suşun karşılaştırılması
- Uyarlanabilir mutasyon deneylerindeki gibi, ekimden sonra plakta ortaya çıkan mutantlar
- Dördüncü şerit olarak Newcombe'un yeniden yayma deneyi

## Kaynaklar

- S. E. Luria ve M. Delbrück, "Mutations of bacteria from virus sensitivity to virus resistance", _Genetics_ 28 (1943), 491–511. Deney, varyans argümanı ve $p_0$ yöntemi. Varsayılan tohum makalenin yılıdır.
- D. E. Lea ve C. A. Coulson, "The distribution of the numbers of mutants in bacterial populations", _Journal of Genetics_ 49 (1949), 264–285. Burada simüle edilen model.
- W. T. Ma, G. vH. Sandri ve S. Sarkar, "Analysis of the Luria–Delbrück distribution using discrete convolution powers", _Journal of Applied Probability_ 29 (1992), 255–267. Yineleme bağıntısı.
- S. Sarkar, W. T. Ma ve G. vH. Sandri, "On fluctuation analysis: a new, simple and efficient method for computing the expected number of mutants", _Genetica_ 85 (1992), 173–179.
- F. M. Stewart, "Fluctuation analysis: the effect of plating efficiency", _Genetica_ 84 (1991), 51–55; M. E. Jones, S. M. Thomas ve A. Rogers, "Luria–Delbrück fluctuation experiments: design and analysis", _Genetics_ 136 (1994), 1209–1216. Kısmi ekim.
- P. L. Foster, "Methods for determining spontaneous mutation rates", _Methods in Enzymology_ 409 (2006), 195–213; W. A. Rosche ve P. L. Foster, "Determining mutation rates in bacterial populations", _Methods_ 20 (2000), 4–17. Kestiricilerin uygulamaya dönük derlemeleri.
- Q. Zheng, "Progress of a half century in the study of the Luria–Delbrück distribution", _Mathematical Biosciences_ 162 (1999), 1–32.
- J. Cairns, J. Overbaugh ve S. Miller, "The origin of mutants", _Nature_ 335 (1988), 142–145.
- H. H. Panjer, "Recursive evaluation of a family of compound distributions", _ASTIN Bulletin_ 12 (1981), 22–26.
- W. Hörmann, "The generation of binomial random variates", _Journal of Statistical Computation and Simulation_ 46 (1993), 101–110 ve "The transformed rejection method for generating Poisson random variables", _Insurance: Mathematics and Economics_ 12 (1993), 39–45. Örnekleyiciler.

## Lisans

[MIT](LICENSE) © Mehmet Burak Taşkaya
