# Luckymutant

**Do mutations arise by chance, or because the cell needs them?** Parallel bacterial cultures are grown from a few cells and plated on selective medium under three hypotheses: mutations arise spontaneously during growth, mutations are induced by the selective agent, or a mixture of the two that you set yourself. The counts of resistant colonies tell the hypotheses apart, and it is their spread that does it, not their average.

Salvador Luria and Max Delbrück asked this in 1943 and settled it without ever watching a mutation happen; their **fluctuation test** is still the standard way to measure a mutation rate, from antibiotic resistance to cancer cells escaping a drug. Rerunning it here a few thousand times, its verdict holds — but the famous variance-to-mean ratio says more about how many tubes you set up than about the bacteria, and a mutation rate you can trust takes around a hundred cultures: with ten, the estimate lands anywhere between half and nearly twice the truth.

**English** | [Türkçe](README.tr.md)

![Forty cultures per lane growing for 21 generations and being plated: scattered counts with two jackpots where mutations arise during growth, near-identical counts where they are induced on the plate](docs/media/hero.gif)

**Live demo: [mehmetburaktaskaya.github.io/luckymutant](https://mehmetburaktaskaya.github.io/luckymutant/)**

## Why I built this

The fluctuation test is one of those experiments whose logic fits in two sentences and still does not feel obvious until you see the plates. "The variance is larger than the mean" is easy to write down. What I wanted to see was where that variance comes from: which culture got lucky, in which generation, and how one early mutation turns into a plate full of colonies while its neighbours have three.

So this page grows the cultures in front of you, under both hypotheses and from the same seed, and prints the theoretical distribution next to the simulated counts. It also let me check something I had only read: how far a mutation rate estimated from ten or twenty tubes can be from the truth.

## What you are looking at

- **Three lanes, one seed.** _Spontaneous_: mutations arise during growth, before selection (the Darwinian hypothesis). _Induced_: no mutants during growth, every plated cell has the same small chance of turning resistant on the selective medium (the acquired or directed hypothesis). _Yours_: a slider moves any share of the mutation supply from growth to the plate. Culture 7 has the same mutations in the first and third lane.
- **Growth.** Every line is one mutant clone, from the division that produced it to its size at plating, on a logarithmic axis. Early lines climb high; most lines start in the last few generations.
- **Plates.** One per culture, with its resistant colonies. Click a plate to follow that culture: the note under the lane says which mutation, in which generation, made its colonies.
- **Counts.** A histogram of colonies per plate on a shared logarithmic axis, with the distribution the lane's model predicts and a Poisson distribution with the same mean.
- **The headline number** is the variance-to-mean ratio of the counts, updated as the plates are counted. Jackpots are marked: plates with more than ten times the median count of their lane.
- **The control.** One button turns every lane into one large culture divided into samples, as in the original paper.
- **Estimating the mutation rate.** The $p_0$ method and a maximum-likelihood estimate for each lane, next to the true rate.
- **How far off can one experiment be?** A Web Worker repeats the whole experiment thousands of times with 10, 20 and 100 cultures and shows the scatter of both estimators.

![The estimator study filling in: 5,000 fluctuation experiments each with 10, 20 and 100 cultures](docs/media/study.gif)

## The model

### Growth

A culture starts with $N_0$ sensitive cells and is plated at $N_t$. That takes $N_t - N_0$ divisions. Each division produces one resistant daughter with probability $\mu$, the mutation rate per cell division, so the number of mutations per culture is Poisson with mean

$$m = \mu\,(N_t - N_0)$$

Every division is equally likely to be the one that mutates, so the culture size $n$ at the time of a mutation is uniform on $[N_0, N_t]$: half of all mutations happen in the last generation. From its first cell the clone grows as a pure birth (Yule) process at $w$ times the rate of the wild type, where $w$ is the relative fitness of mutants before selection. When the wild type has grown from $n$ to $N_t$, the clone size $K$ is geometric:

$$P(K = k) = p\,(1-p)^{k-1}, \qquad p = \left(\frac{n}{N_t}\right)^{w}$$

This is the formulation of Lea and Coulson (1949): deterministic growth of the wild type, random mutations, randomly growing clones.

**How it is simulated.** Per culture: one Poisson draw for the number of mutations, one uniform draw per mutation for its culture size $n$, one geometric draw per mutation for its clone. No cell is tracked, so $10^{10}$ cells cost as much as $10^5$, and nothing is approximated beyond the model itself. Every culture has random number streams of its own, derived from the seed, for growth, plating and induction. The third lane thins the first lane's mutations with draws that are made in every lane, which is why the lanes share their jackpots.

### Lag, plating, induction

- **Phenotypic lag** $L$: a clone is resistant only if its mutation is at least $L$ wild-type generations old at plating, that is, if $n \le 2^{-L} N_t$.
- **Plating**: each cell is plated and counted with probability $z$ (share plated × plating efficiency). The colonies of a clone are $\mathrm{Binomial}(K, z)$.
- **Induction**: each of the $zN_t$ plated sensitive cells turns resistant with probability $\pi$; the count is $\mathrm{Binomial}(zN_t, \pi)$, Poisson for all practical purposes. By default $\pi$ is set so that a fully induced lane expects exactly as many colonies as a fully spontaneous one.
- **The third lane** with share $a$: mutations during growth at rate $(1-a)\mu$, induction with probability $a\pi$.
- **The control**: one culture with the volume of all $C$ cultures together, inoculated and grown to the same densities, divided into $C$ samples. The counts are a multinomial draw from its resistant cells.

Binomial and Poisson draws are exact for any size: inversion when the mean is below 10, Hörmann's transformed rejection (BTRS, PTRS) above.

### Theory

With $w = 1$, $L = 0$, $z = 1$ and $N_0 \ll N_t$, averaging the geometric clone over the uniform $n$ gives clones of size $k$ with probability $1/(k(k+1))$, and a Poisson number of them has the Luria–Delbrück distribution. It is computed with the recursion of Ma, Sandri and Sarkar (1992):

$$p_0 = e^{-m}, \qquad p_n = \frac{m}{n}\sum_{i=0}^{n-1}\frac{p_i}{n-i+1}$$

Its tail is $P(r > n) \approx m/n$, and the expected number of mutants is

$$E[r] = \mu\,N_t\,\ln\frac{N_t}{N_0} = \mu\,N_t\,g\,\ln 2$$

for $g$ generations. The mutant fraction rises by $\mu \ln 2$ per generation, where induction would keep it constant.

For general settings the colonies left by one mutation at culture share $x = n/N_t$ are a thinned geometric variable,

$$P(0 \mid x) = \frac{p(1-z)}{c}, \qquad P(j \mid x) = \frac{pz}{c^2}\,\rho^{\,j-1}, \qquad c = p + z - pz, \quad \rho = \frac{(1-p)\,z}{c}, \quad p = x^w$$

which is averaged over $x$ uniform on $[N_0/N_t,\ 2^{-L}]$ by Gauss–Legendre quadrature in $\ln x$ to give $q_j$. The counts are then a compound Poisson sum, computed with Panjer's recursion, of which the formula above is the special case $q_j = 1/(j(j+1))$:

$$p_0 = e^{-\lambda(1-q_0) - \Lambda}, \qquad p_n = \frac{1}{n}\sum_{j=1}^{n} j\,(\lambda q_j + \Lambda\,\delta_{j1})\,p_{n-j}$$

with $\lambda = (1-a)\,\mu\,N_t\,(2^{-L} - N_0/N_t)$ expressed mutations and $\Lambda = a\,\pi\,z\,N_t$ induced colonies. The table is exact up to 2,048 colonies; beyond it the curve uses $\lambda\,P(\text{one clone} \ge n)$.

### Estimators

**$p_0$ method.** A culture has no colonies exactly when none of its mutations reaches the plate:

$$\hat m = \frac{-\ln p_0}{1 - q_0}, \qquad \hat\mu = \frac{\hat m}{N_t - N_0}$$

For full plating $q_0 = 0$ and this is $\hat m = -\ln p_0$. For partial plating and a negligible inoculum $1 - q_0 = -z\ln z/(1-z)$, the known correction $\hat m = -\ln p_0\,(z-1)/(z \ln z)$.

**Maximum likelihood.** $\hat m$ maximises $\sum_i \ln p_{r_i}(m)$ over the observed counts $r_i$, with $p_n(m)$ from the recursion and $q_j$ computed for the plated share. Counts of 512 or more enter as right-censored ("at least 512"), which keeps the likelihood exact and the recursion short; if more than half the plates are censored no estimate is given.

Both estimators assume the classical conditions ($w = 1$, no lag, no induction).

### Defaults

| Setting                       |                                               Default |
| ----------------------------- | ----------------------------------------------------: |
| Mutation rate $\mu$           |                                $10^{-8}$ per division |
| Cells inoculated $N_0$        |                                                   100 |
| Cells at plating $N_t$        |           $2\times10^{8}$ (20.9 generations, $m = 2$) |
| Parallel cultures             |                                                    40 |
| Share plated $z$              |                                                  100% |
| Relative fitness $w$, lag $L$ |                                            1.00, none |
| Induction probability $\pi$   | matched to the spontaneous mean ($1.45\times10^{-7}$) |
| Third lane                    |                                           50% induced |
| Seed                          |                                                  1943 |

### What it leaves out

- The wild type grows deterministically and never stops: no stationary phase, no death, and every culture reaches exactly $N_t$. Real tubes differ in their final numbers, which adds variance.
- With a handful of inoculated cells the first divisions of a real culture are irregular; the model ignores that and lets a clone from the very first divisions outgrow its culture. Both matter only for mutations too early to occur at realistic rates.
- Clones divide at exponentially distributed intervals. Real division times vary less, which shifts the probabilities of the smallest counts; perfectly synchronous division (clones of 1, 2, 4, 8 … cells) is the other extreme.
- Mutants are too rare to slow the wild type, one mutation gives one mutant daughter, no back mutation.
- Phenotypic lag is all or nothing and counted in wild-type generations.
- Plating is an independent draw per cell: no crowding, no colonies arising on the plate later, one induction probability for all cells.
- The induced lane is the 1943 alternative in its simplest form. Rejecting it shows that resistant mutants exist before selection; it does not show that no mutation is ever influenced by the conditions on the plate, a question reopened by Cairns, Overbaugh and Miller (1988).
- No numbers from the 1943 paper are shown. Everything on the page is simulated.

## Things I found

All figures come from `npm run measure` (seed 1943, default settings unless stated).

1. **The spread, not the mean, separates the hypotheses, and the mean is misleading on its own.** On the default page the variance-to-mean ratio is 22.7 with spontaneous mutation, 1.31 with induction and 3.69 for the half-and-half lane, with 40 cultures each. All three lanes expect 29.0 colonies per plate. The induced lane averages 29.9; the spontaneous lane averages 10.5 with a median of 4, because the expectation is carried by jackpots that 40 cultures rarely contain. Over 5,000 repeats, the mean of 40 spontaneous cultures was below its expected value 88.6% of the time.
2. **The simulation matches the recursion.** In 200,000 cultures with $m = 2$ the share without mutants was 0.13592 (theory $e^{-2} = 0.13534$, standard error 0.00076), and the shares with 1 to 5 mutants were 0.13589, 0.11271, 0.08936, 0.07192, 0.05790 against 0.13534, 0.11278, 0.09022, 0.07180, 0.05752 from the recursion. More than 1,000 mutants turned up in 0.199% of cultures; the tail formula $m/n$ says 0.200%.
3. **The control is Poisson, as it should be.** With one culture split into 40 samples, the ratio averaged 0.993 over 2,000 repeats under spontaneous mutation (theory 1); the induced lane averaged 1.001. With separate cultures the same settings gave a median ratio of 45.0.
4. **The variance-to-mean ratio is not a property of the organism.** Its theoretical value with the default settings is about 276,000. The median over 2,000 experiments was 14.4 with 10 cultures, 28.1 with 20 and 99.5 with 100: more cultures give rarer jackpots a chance to appear. The ratio says "not Poisson" reliably and nothing more.
5. **Ten cultures give a rough mutation rate.** Over 2,000 experiments, 95% of the maximum-likelihood estimates lay between 0.51 and 1.78 times the true rate with 10 cultures, 0.66 to 1.49 with 20, and 0.83 to 1.20 with 100. The $p_0$ method gave no estimate in 23.8% of the 10-culture experiments (no empty plate) and was biased low in the rest (median 0.80 times the truth); with 100 cultures it ranged from 0.78 to 1.33.
6. **Violated assumptions bias both methods quietly.** With a phenotypic lag of three generations the estimates centred on 0.12 ($p_0$) and 0.14 (likelihood) of the true rate with 100 cultures, close to $2^{-3}$. With mutants growing at 0.7 times the wild-type rate the likelihood estimate dropped to 0.89 while the $p_0$ estimate did not move, since it never looks at clone sizes.

I expected the estimators to behave and the model to reproduce the textbook result, and both did. Nothing here disagrees with Luria and Delbrück's conclusion. What I had not expected was how weak the sample variance-to-mean ratio is as a number: the famous quantity depends on how many tubes were set up.

## What it comes to

**The 1943 conclusion holds.** Nothing here argues with it. Mutations in the model arise during growth, before the cells ever meet the selective agent, and the shape of the counts betrays it every time: a plate crowded with colonies next to a plate with none is the signature of a mutation that happened early in one tube and late or never in another. Induction cannot produce that pattern, and the control lane — one culture split into many samples — shows the plating itself adds almost no spread.

What the simulation adds is a caution about the numbers people quote from the test.

- **The average is the wrong summary.** In a typical set of 40 cultures the mean colony count sits below its own expected value about nine times in ten, because that expectation rides on rare jackpot tubes most experiments never see.
- **The variance-to-mean ratio belongs to the experiment, not the organism.** Same bacteria, same mutation rate: about 14 with ten cultures, about 100 with a hundred. It is a dependable way to say "not Poisson" and close to meaningless as a number to carry between papers.
- **A mutation rate needs tubes.** Ten cultures put the estimate anywhere between half and nearly twice the truth; a hundred bring it inside roughly ±20%.
- **A broken assumption does not announce itself.** Give the mutants a three-generation lag before they can grow on the plate, or let them grow more slowly than the wild type, and both estimators return a confident, wrong number.

In one line: trust what the fluctuation test says about the question it was built for, and treat any single number it hands you as something that depends on how the experiment was laid out.

## Controls

| Control                      | What it does                                                      |
| ---------------------------- | ----------------------------------------------------------------- |
| Cells inoculated, at plating | $N_0$ and $N_t$; the number of generations follows                |
| Parallel cultures            | 10 to 200                                                         |
| Control                      | One large culture split into samples                              |
| Mutation rate $\mu$          | $10^{-10}$ to $10^{-6}$ per division                              |
| Relative fitness             | Growth rate of mutants before selection, 0.5 to 1.5               |
| Phenotypic lag               | 0 to 6 generations                                                |
| Share plated                 | 1% to 100%, including plating efficiency                          |
| Induction                    | Matched to the spontaneous mean, or a probability per plated cell |
| Third lane                   | Share of mutations induced, 0 to 100%                             |
| Seed                         | Same seed, same cultures                                          |

The whole state is in the query string; "Copy link to this setup" copies it.

| Key     | Action                                  |
| ------- | --------------------------------------- |
| `Space` | Play or pause                           |
| `[` `]` | Slower, faster                          |
| `.`     | Advance one generation                  |
| `R`     | Restart from the inoculum               |
| `S`     | Skip to the colony count                |
| `←` `→` | Follow the previous or next culture     |
| `J`     | Follow the fullest plate                |
| `C`     | Control: one culture split into samples |
| `N`     | New seed                                |
| `M`     | Run the estimator study again           |
| `T`     | Light or dark theme                     |
| `?`     | Shortcut list                           |

With `prefers-reduced-motion` nothing plays by itself: the page opens on the finished count.

![The split control in the dark theme: all three lanes close to a variance-to-mean ratio of one](docs/media/control-dark.png)

## Running it locally

```bash
npm install
npm run dev        # development server
npm test           # unit tests for the model, against theory
npm run lint       # ESLint and Prettier
npm run build      # type-check and production build into dist/
npm run measure    # print the figures used in this README
npm run capture    # re-record the media (needs Chrome and ffmpeg, run after a build)
```

### Layout

```
src/sim/        the model: samplers, experiment, theory, estimators, study; no DOM, runs in Node and in a worker
src/ui/         canvas renderers, settings panel, URL state
src/worker/     estimator study worker
tests/          Vitest suite for src/sim
scripts/        measure.ts (README figures), capture.mjs (README media)
```

The tests hold the simulation to theory within Monte Carlo error: the samplers against their exact distributions (including binomial draws from $10^{10}$ cells), the recursion against its definition and closed forms, $P(0) = e^{-m}$ and the low counts against the recursion, the general distribution with fitness, lag, partial plating and a large inoculum, the induced lane and the split control at a variance-to-mean ratio of one, the mean growing as $\mu N_t g \ln 2$, both estimators recovering the input rate, the $2^{-L}$ bias under lag, and the same seed always giving the same experiment.

### Deploying

`.github/workflows/deploy.yml` builds and publishes to GitHub Pages on every push to `main`. The base path is taken from the repository name at build time. In the repository settings, set Pages → Source to "GitHub Actions". To build for another path by hand: `BASE_PATH=/some/path/ npm run build`.

## Roadmap

- Cultures that differ in their final cell number, and what that does to the estimators
- Less variable division times, with Haldane's synchronous model as the limit
- Confidence intervals for the likelihood estimate, and a comparison of two strains
- Mutants arising on the plate after plating, as in the adaptive mutation experiments
- Newcombe's respreading experiment as a fourth lane

## References

- S. E. Luria and M. Delbrück, "Mutations of bacteria from virus sensitivity to virus resistance", _Genetics_ 28 (1943), 491–511. The experiment, the variance argument and the $p_0$ method. The default seed is the year.
- D. E. Lea and C. A. Coulson, "The distribution of the numbers of mutants in bacterial populations", _Journal of Genetics_ 49 (1949), 264–285. The model simulated here.
- W. T. Ma, G. vH. Sandri and S. Sarkar, "Analysis of the Luria–Delbrück distribution using discrete convolution powers", _Journal of Applied Probability_ 29 (1992), 255–267. The recursion.
- S. Sarkar, W. T. Ma and G. vH. Sandri, "On fluctuation analysis: a new, simple and efficient method for computing the expected number of mutants", _Genetica_ 85 (1992), 173–179.
- F. M. Stewart, "Fluctuation analysis: the effect of plating efficiency", _Genetica_ 84 (1991), 51–55, and M. E. Jones, S. M. Thomas and A. Rogers, "Luria–Delbrück fluctuation experiments: design and analysis", _Genetics_ 136 (1994), 1209–1216. Partial plating.
- P. L. Foster, "Methods for determining spontaneous mutation rates", _Methods in Enzymology_ 409 (2006), 195–213, and W. A. Rosche and P. L. Foster, "Determining mutation rates in bacterial populations", _Methods_ 20 (2000), 4–17. Practical reviews of the estimators.
- Q. Zheng, "Progress of a half century in the study of the Luria–Delbrück distribution", _Mathematical Biosciences_ 162 (1999), 1–32.
- J. Cairns, J. Overbaugh and S. Miller, "The origin of mutants", _Nature_ 335 (1988), 142–145.
- H. H. Panjer, "Recursive evaluation of a family of compound distributions", _ASTIN Bulletin_ 12 (1981), 22–26.
- W. Hörmann, "The generation of binomial random variates", _Journal of Statistical Computation and Simulation_ 46 (1993), 101–110, and "The transformed rejection method for generating Poisson random variables", _Insurance: Mathematics and Economics_ 12 (1993), 39–45. The samplers.

## Licence

[MIT](LICENSE) © Mehmet Burak Taşkaya
