import React, { lazy, Suspense, useEffect, useRef, useState } from 'react';
import { motion, useScroll, useTransform, useInView } from 'framer-motion';
import { Layout } from '@/components/layout';
import { Button } from '@/components/ui/button';
import { Link } from 'wouter';
import { ArrowRight } from 'lucide-react';

const HomeCuratorGallery = lazy(() => import('@/components/home-curator-gallery'));

// Hero & atmospheric
import heroImg from '@assets/IMG_7231_1786577335236.jpeg';
import keyholePlatesImg from '@assets/66a1acd36dde2b9954603d1fabb9c401badd09f4_1783679793165.webp';
import platesCollectionImg from '@assets/8c27f3e260a41a3a3362919afe04c61d1e3be61a_1783679793164.webp';

// Homepage product cutouts supplied by the user
import vaseCutoutImg from '@assets/ALTAMO_vase_1797523890306.png';
import tureenCutoutImg from '@assets/ALTAMO_tureen_1797523890306.png';
import eggCutoutImg from '@assets/ALTAMO_egg_1797523890306.png';

// Cutlery
import forkImg from '@assets/7adead752b0c6e15c55e21a2b62200b527e06a60_1783679793164.webp';
import spoonImg from '@assets/1572e47c56890da1c05318fecfff17703f691e6b_1783679793165.webp';
import knifeImg from '@assets/c450b7fc0359456efbc7c62bc671cb759686c134_1783679793166.webp';

// Keys
import keyOrnateImg from '@assets/8c71473387efa64f81407be5adda47e845d933e0_1783679793164.webp';
import keyPearlImg from '@assets/ede569ecabba6caf47e3f878acb6e21d83f392fd_1783679793166.webp';
import keyHorizImg from '@assets/542f8d5773695d21e0e285968025034e41edd21e_1783679793165.webp';

// Keyhole
import keyholeImg from '@assets/52a243dcc7a329769fe523baaf7b2dd0da7ca86f_1783679793164.webp';
import keyholeVelvetImg from '@assets/bb246febba3eef9cb8964a9d2fc8f6bb110fbd15_1783679793165.webp';

// Vase with eyes (transparent bg)
import vaseEyesImg from '@assets/c2145956eaceb42c17ef9ef93c9c356c89ccd3cc_1783679793166.webp';

// Heraldic
import crestImg from '@assets/197098aeb793ac905cce6d28a96494917d54816f_1783679793165.webp';

// ─── Reusable animation wrappers ────────────────────────────────────────────

function FadeUp({
  children,
  delay = 0,
  className = '',
}: {
  children: React.ReactNode;
  delay?: number;
  className?: string;
}) {
  const ref = useRef(null);
  const inView = useInView(ref, { once: true, margin: '-80px' });
  return (
    <motion.div
      ref={ref}
      className={className}
      initial={{ opacity: 0, y: 50 }}
      animate={inView ? { opacity: 1, y: 0 } : {}}
      transition={{ duration: 0.9, delay, ease: [0.25, 0.1, 0.25, 1] }}
    >
      {children}
    </motion.div>
  );
}

function FadeIn({
  children,
  delay = 0,
  className = '',
}: {
  children: React.ReactNode;
  delay?: number;
  className?: string;
}) {
  const ref = useRef(null);
  const inView = useInView(ref, { once: true, margin: '-60px' });
  return (
    <motion.div
      ref={ref}
      className={className}
      initial={{ opacity: 0 }}
      animate={inView ? { opacity: 1 } : {}}
      transition={{ duration: 1.1, delay, ease: 'easeOut' }}
    >
      {children}
    </motion.div>
  );
}

function SlideIn({
  children,
  from = 'left',
  delay = 0,
  className = '',
}: {
  children: React.ReactNode;
  from?: 'left' | 'right';
  delay?: number;
  className?: string;
}) {
  const ref = useRef(null);
  const inView = useInView(ref, { once: true, margin: '-80px' });
  return (
    <motion.div
      ref={ref}
      className={className}
      initial={{ opacity: 0, x: from === 'left' ? -60 : 60 }}
      animate={inView ? { opacity: 1, x: 0 } : {}}
      transition={{ duration: 1.0, delay, ease: [0.25, 0.1, 0.25, 1] }}
    >
      {children}
    </motion.div>
  );
}

// Toggle to restore the editorial sections between "Выбор куратора" and "О нас"
const SHOW_HOMEPAGE_EDITORIAL_SECTIONS = false;

// ─── Home Page ───────────────────────────────────────────────────────────────

export default function Home() {
  // Hero parallax
  const heroRef = useRef(null);
  const videoRef = useRef<HTMLVideoElement | null>(null);
  const [heroVideoSrc, setHeroVideoSrc] = useState<string>(() =>
    typeof window !== 'undefined' && window.matchMedia('(max-width: 768px)').matches
      ? '/hero2-mobile.mp4'
      : '/hero2-desktop.mp4',
  );
  const [heroVideoReady, setHeroVideoReady] = useState(false);

  const tryStartHeroVideo = () => {
    const video = videoRef.current;
    if (!video) return;
    video.muted = true;
    if (video.readyState >= 2) {
      setHeroVideoReady(true);
    }
    if (video.paused) {
      void video.play().catch(() => {
        // Low Power Mode or autoplay restriction: poster remains visible.
      });
    }
  };

  useEffect(() => {
    const mq = window.matchMedia('(max-width: 768px)');
    const updateSrc = () => {
      setHeroVideoSrc(mq.matches ? '/hero2-mobile.mp4' : '/hero2-desktop.mp4');
    };
    updateSrc();
    mq.addEventListener('change', updateSrc);
    return () => mq.removeEventListener('change', updateSrc);
  }, []);

  useEffect(() => {
    tryStartHeroVideo();
  }, [heroVideoSrc]);

  const { scrollYProgress: heroScroll } = useScroll({
    target: heroRef,
    offset: ['start start', 'end start'],
  });
  const heroY = useTransform(heroScroll, [0, 1], ['0%', '30%']);
  const heroOpacity = useTransform(heroScroll, [0, 0.8], [1, 0]);

  return (
    <Layout>
      {/* ── HERO ─────────────────────────────────────────────────────────── */}
      <section
        ref={heroRef}
        className="relative h-screen min-h-[600px] overflow-hidden flex items-center justify-center -mt-24 bg-[#0a0a0a]"
      >
        {/* Video background with instant poster */}
        <div className="absolute inset-0 z-0">
          <img
            src="/images/hero2-poster.webp"
            alt=""
            aria-hidden="true"
            fetchPriority="high"
            decoding="async"
            className="absolute inset-0 w-full h-full object-cover"
            style={{ objectPosition: 'center center' }}
          />
          <video
            ref={videoRef}
            src={heroVideoSrc}
            autoPlay
            muted
            loop
            playsInline
            preload="auto"
            poster="/images/hero2-poster.webp"
            onLoadedData={() => {
              setHeroVideoReady(true);
              tryStartHeroVideo();
            }}
            onCanPlay={() => {
              setHeroVideoReady(true);
              tryStartHeroVideo();
            }}
            onPlaying={() => setHeroVideoReady(true)}
            className={`relative w-full h-full object-cover transition-opacity duration-200 ${
              heroVideoReady ? 'opacity-100' : 'opacity-0'
            }`}
            style={{ objectPosition: 'center center' }}
          />
          <div
            className="absolute inset-0"
            style={{
              background: 'radial-gradient(ellipse at center, rgba(0, 0, 0, 0.48) 0%, rgba(0, 0, 0, 0.34) 56%, rgba(0, 0, 0, 0.30) 100%)',
            }}
          />
        </div>

        {/* Hero text */}
        <motion.div
          className="relative z-10 text-center px-8 py-12 md:px-16 md:py-16 max-w-3xl mx-4"
          style={{ opacity: heroOpacity }}
          initial={{ opacity: 0, y: 20, scale: 0.99 }}
          animate={{ opacity: 1, y: 0, scale: 1 }}
          transition={{ duration: 0.75, ease: [0.25, 0.1, 0.25, 1], delay: 0.05 }}
        >
          <motion.span
            className="uppercase tracking-[0.2em] md:tracking-[0.35em] text-[9px] md:text-xs mb-6 block text-white/60 text-center w-full"
            initial={{ opacity: 0 }}
            animate={{ opacity: 1 }}
            transition={{ delay: 0.2, duration: 0.65 }}
          >
            Основано в MMXXV
          </motion.span>
          <motion.h1
            className="text-4xl md:text-6xl lg:text-7xl text-white mb-4 font-serif leading-tight"
            initial={{ opacity: 0, y: 14 }}
            animate={{ opacity: 1, y: 0 }}
            transition={{ delay: 0.15, duration: 0.7, ease: [0.25, 0.1, 0.25, 1] }}
          >
            Красота,{' '}
            <em className="italic font-light whitespace-nowrap">пережившая время</em>
          </motion.h1>
          <motion.p
            className="text-base md:text-lg text-white/80 mb-8 leading-[110%] text-center mx-auto max-w-sm md:max-w-md"
            initial={{ opacity: 0 }}
            animate={{ opacity: 1 }}
            transition={{ delay: 0.3, duration: 0.65 }}
          >
            Европейский винтаж
          </motion.p>
          <motion.div
            initial={{ opacity: 0, y: 8 }}
            animate={{ opacity: 1, y: 0 }}
            transition={{ delay: 0.4, duration: 0.6 }}
          >
            <Link
              href="/catalog"
              className="group relative inline-flex h-[38px] min-h-[38px] items-center justify-center rounded-none focus-visible:outline-none focus-visible:ring-1 focus-visible:ring-ring before:absolute before:inset-x-0 before:-inset-y-[3px] before:content-['']"
            >
              <span className="night-rarities-button relative z-10 inline-flex h-[30px] items-center justify-center gap-2 rounded-none bg-[#F3ECE0] px-[14px] text-xs tracking-[0.15em] text-[#504532] shadow-none transition-colors group-hover:bg-[#E9E0D2] group-active:bg-[#E9E0D2]">
                <span>К редкостям</span>
                <ArrowRight className="night-rarities-arrow-day h-4 w-4" strokeWidth={1.2} aria-hidden="true" />
                <svg className="night-rarities-arrow hidden h-2 w-9" viewBox="0 0 36 8" fill="none" stroke="currentColor" strokeWidth="0.8" aria-hidden="true">
                  <path d="M0 4h35M31 1l4 3-4 3" />
                </svg>
              </span>
            </Link>
          </motion.div>
        </motion.div>

        {/* Scroll indicator */}
        <motion.div
          className="absolute bottom-8 left-1/2 -translate-x-1/2 z-10 flex flex-col items-center gap-2"
          initial={{ opacity: 0 }}
          animate={{ opacity: 1 }}
          transition={{ delay: 0.7, duration: 0.7 }}
        >
          <span className="text-white/40 text-[9px] uppercase tracking-[0.3em]">Scroll</span>
          <motion.div
            className="w-px h-12 bg-white/30"
            animate={{ scaleY: [0, 1, 0], originY: 0 }}
            transition={{ duration: 1.8, repeat: Infinity, ease: 'easeInOut' }}
          />
        </motion.div>
      </section>

      {/* ── MARQUEE ──────────────────────────────────────────────────────── */}
      <div className="bg-[#0a0a0a] text-white/80 py-4 overflow-hidden flex whitespace-nowrap border-y border-white/5">
        {[0, 1].map((i) => (
          <div key={i} className="animate-marquee inline-block" aria-hidden={i > 0}>
            {[
              'Антикварный фарфор',
              '✦',
              'Винтажный хрусталь',
              '✦',
              'Исторические мануфактуры',
              '✦',
              'Редкие находки',
              '✦',
              'Коллекционные вазы',
              '✦',
              'Наборы в оригинальных коробках',
              '✦',
            ].map((item, idx) => (
              <span key={idx} className="mx-8 text-[11px] uppercase tracking-[0.25em]">
                {item}
              </span>
            ))}
          </div>
        ))}
      </div>

      {/* ── KEYHOLE EDITORIAL ────────────────────────────────────────────── */}
      <section className="grid grid-cols-1 lg:grid-cols-2 min-h-[85vh]">
        <SlideIn from="left" className="relative overflow-hidden min-h-[60vh] lg:min-h-auto order-2 lg:order-1">
          <img
            src={keyholePlatesImg}
            alt="Коллекция"
            loading="lazy"
            decoding="async"
            className="absolute inset-0 w-full h-full object-cover"
          />
          <div className="absolute inset-0 bg-black/20" />
        </SlideIn>
        <div className="bg-[#0c0c0c] flex items-center px-8 py-10 lg:px-20 lg:py-20 order-1 lg:order-2">
          <div className="max-w-lg">
            <FadeUp delay={0.1}>
              <span className="text-white/30 text-[10px] uppercase tracking-[0.3em] mb-8 block">
                Дух коллекции
              </span>
            </FadeUp>
            <FadeUp delay={0.2}>
              <h2 className="font-serif text-4xl md:text-5xl text-white mb-8 leading-tight">
                Сквозь замочную скважину{' '}
                <span className="italic font-light">времени</span>
              </h2>
            </FadeUp>
            <FadeUp delay={0.3}>
              <p className="text-white/55 text-lg font-light leading-relaxed mb-6">
                Каждый предмет из нашего собрания несёт в себе взгляд ушедшей эпохи. Мы
                находим их в закрытых частных коллекциях, на аукционах старых домов,
                в семейных особняках — там, куда не добирается время.
              </p>
            </FadeUp>
            <FadeUp delay={0.4}>
              <p className="text-white/40 text-base font-light leading-relaxed mb-10">
                Глаз стал символом ALTAMO — безмолвным свидетелем чужих жизней, встреч и прощаний. Он помнит и хранит чужие тайны. Теперь ему предстоит стать свидетелем вашей истории.
              </p>
            </FadeUp>
            <FadeUp delay={0.5}>
              <Link href="/catalog">
                <Button
                  variant="outline"
                  className="rounded-none border-white/20 text-white/70 hover:bg-white/10 hover:text-white uppercase tracking-[0.2em] text-[10px] h-12 px-8"
                >
                  Изучить коллекцию
                </Button>
              </Link>
            </FadeUp>
          </div>
        </div>
      </section>

      {/* ── FEATURED PRODUCTS ────────────────────────────────────────────── */}
      <section className="bg-[#11100F] py-20 text-[#F2EDE2] md:py-32">
        <div className="container mx-auto px-4">
          <FadeUp>
            <div className="mb-10 text-center md:mb-12 md:text-left">
              <h2 className="font-serif text-[27.5px] italic md:text-[40.8px]">Выбор куратора</h2>
            </div>
          </FadeUp>

          <Suspense fallback={<div className="min-h-[290px] sm:min-h-[340px] lg:min-h-[380px]" />}>
            <HomeCuratorGallery />
          </Suspense>
          <div className="mt-10 flex justify-center md:mt-10 md:justify-end">
            <Link
              href="/catalog"
              className="inline-flex items-center justify-center border border-[#F2EDE2]/45 bg-transparent px-6 py-2.5 font-sans text-[10px] font-normal uppercase tracking-[0.2em] text-[#F2EDE2] transition-colors hover:border-[#F2EDE2] hover:bg-[#F2EDE2]/10"
            >
              Смотреть коллекцию
            </Link>
          </div>
        </div>
      </section>

      {SHOW_HOMEPAGE_EDITORIAL_SECTIONS && (
        <>
          {/* ── FULL-BLEED EDITORIAL: PLATES ─────────────────────────────────── */}
      <section className="relative h-[75vh] min-h-[500px] overflow-hidden flex items-center justify-center">
        <FadeIn className="absolute inset-0 z-0">
          <img
            src={platesCollectionImg}
            alt="Коллекция посуды"
            className="w-full h-full object-cover"
          />
          <div className="absolute inset-0 bg-black/50" />
        </FadeIn>
        <div className="relative z-10 text-center px-4 max-w-2xl mx-auto">
          <FadeUp>
            <span className="text-white/40 text-[10px] uppercase tracking-[0.35em] block mb-6">
              Редкое собрание
            </span>
          </FadeUp>
          <FadeUp delay={0.15}>
            <blockquote className="font-serif text-3xl md:text-4xl lg:text-5xl text-white leading-tight italic font-light mb-8">
              «Из прошлого — в вашу историю»
            </blockquote>
          </FadeUp>
          <FadeUp delay={0.3}>
            <Link href="/catalog">
              <div className="inline-block border border-white/70 bg-white/10 backdrop-blur-sm px-10 py-4 cursor-pointer hover:bg-white/20 transition-colors">
                <span className="text-white text-[11px] uppercase tracking-[0.3em] font-medium">
                  Смотреть весь каталог →
                </span>
              </div>
            </Link>
          </FadeUp>
        </div>
      </section>

      {/* ── CUTLERY FLOAT ────────────────────────────────────────────────── */}
      <section className="bg-[#050505] py-10 md:py-16 overflow-hidden">
        <div className="container mx-auto px-4 mb-10">
          <FadeUp>
            <span className="text-white/25 text-[10px] uppercase tracking-[0.35em] block mb-4">
              Столовые приборы
            </span>
            <h2 className="font-serif text-4xl md:text-5xl text-white leading-tight">
              Серебряные{' '}
              <span className="italic font-light">церемонии</span>
            </h2>
          </FadeUp>
        </div>

        <div className="max-w-2xl mx-auto px-8 flex flex-col gap-5">
          {[
            { src: forkImg, delay: 0, label: 'Вилка' },
            { src: spoonImg, delay: 0.15, label: 'Ложка' },
            { src: knifeImg, delay: 0.3, label: 'Нож' },
          ].map(({ src, delay, label }) => (
            <motion.div
              key={label}
              className="flex items-center gap-6"
              initial={{ opacity: 0, x: -60 }}
              whileInView={{ opacity: 1, x: 0 }}
              viewport={{ once: true, margin: '-80px' }}
              transition={{ duration: 1.0, delay, ease: [0.25, 0.1, 0.25, 1] }}
            >
              <motion.div
                className="relative flex-shrink-0"
                style={{ width: '320px', height: '80px', overflow: 'hidden' }}
                whileHover={{ scale: 1.03 }}
                transition={{ duration: 0.5 }}
              >
                <img
                  src={src}
                  alt={label}
                  style={{
                    position: 'absolute',
                    width: '80px',
                    height: '320px',
                    left: '120px',
                    top: '-120px',
                    transform: 'rotate(90deg)',
                    transformOrigin: '50% 50%',
                    objectFit: 'contain',
                  }}
                />
              </motion.div>
              <div className="flex-1 h-px bg-white/10" />
              <span className="text-white/25 text-[9px] uppercase tracking-[0.3em] flex-shrink-0">
                {label}
              </span>
            </motion.div>
          ))}
        </div>
      </section>

      {/* ── VASES GALLERY ────────────────────────────────────────────────── */}
      <section className="bg-[#080808] py-0 border-t border-white/5">
        <div className="grid grid-cols-1 md:grid-cols-3">
          {[
            {
              src: vaseCutoutImg,
              id: 144,
              title: 'Ваза • Thomas Ivory',
              delay: 0,
            },
            {
              src: tureenCutoutImg,
              id: 73,
              title: 'Супница • Rosenthal',
              delay: 0.12,
            },
            {
              src: eggCutoutImg,
              id: 147,
              title: 'Шкатулка • Rudolf Kämmer',
              delay: 0.24,
            },
          ].map(({ src, id, title, delay }) => (
            <motion.div
              key={id}
              className="relative"
              initial={{ opacity: 0 }}
              whileInView={{ opacity: 1 }}
              viewport={{ once: true, margin: '-80px' }}
              transition={{ duration: 1.1, delay }}
            >
              <Link
                href={`/product/${id}`}
                aria-label={title}
                data-testid={`home-featured-product-${id}`}
                className="group block focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-white/70"
              >
                <div className="relative aspect-square overflow-hidden">
                  <motion.img
                    src={src}
                    alt=""
                    className="absolute inset-0 h-full w-full object-contain p-6 md:p-10"
                    whileHover={{ scale: 1.03 }}
                    transition={{ duration: 0.8, ease: [0.25, 0.1, 0.25, 1] }}
                  />
                </div>
                <h3 className="px-8 pt-2 pb-6 font-serif text-2xl text-white">
                  {title}
                </h3>
              </Link>
            </motion.div>
          ))}
        </div>
      </section>

      {/* ── KEYS & MYSTERIES ─────────────────────────────────────────────── */}
      <section className="bg-[#0a0a0a] py-0 relative overflow-hidden">
        {/* Full-bleed key image */}
        <div className="relative h-[60vh] min-h-[400px]">
          <FadeIn className="absolute inset-0">
            <img
              src={keyHorizImg}
              alt="Золотой ключ"
              className="w-full h-full object-cover"
            />
            <div className="absolute inset-0 bg-black/55" />
          </FadeIn>
          <div className="absolute inset-0 flex items-center justify-end pr-12 md:pr-24">
            <FadeUp delay={0.2} className="max-w-md text-right">
              <span className="text-white/30 text-[10px] uppercase tracking-[0.35em] block mb-5">
                Антиквариат
              </span>
              <h2 className="font-serif text-4xl md:text-5xl text-white mb-6 leading-tight">
                Ключи к{' '}
                <span className="italic font-light">тайным комнатам</span>
              </h2>
              <p className="text-white/45 font-light leading-relaxed">
                Антикварные ключи с миниатюрными портретами — предметы
                роскоши и символы доверия в одном. Каждый — уникальный
                артефакт своей эпохи.
              </p>
            </FadeUp>
          </div>
        </div>

        {/* Three floating keys */}
        <div className="container mx-auto px-4 py-10 md:py-20">
          <div className="grid grid-cols-3 gap-6 max-w-2xl mx-auto">
            {[
              { src: keyOrnateImg, label: 'Ключ с эмалью', delay: 0 },
              { src: keyholeImg, label: 'Накладка замка', delay: 0.15 },
              { src: keyPearlImg, label: 'Ключ с жемчугом', delay: 0.3 },
            ].map(({ src, label, delay }) => (
              <motion.div
                key={label}
                className="flex flex-col items-center gap-4"
                initial={{ opacity: 0, y: 30 }}
                whileInView={{ opacity: 1, y: 0 }}
                viewport={{ once: true }}
                transition={{ duration: 0.8, delay }}
              >
                <motion.div
                  whileHover={{ y: -8, rotate: 2 }}
                  transition={{ duration: 0.4 }}
                  className="w-full flex justify-center"
                >
                  <img
                    src={src}
                    alt={label}
                    className="night-no-shadow max-h-56 object-contain drop-shadow-[0_20px_40px_rgba(200,160,50,0.2)]"
                  />
                </motion.div>
                <span className="text-white/25 text-[9px] uppercase tracking-[0.25em] text-center">
                  {label}
                </span>
              </motion.div>
            ))}
          </div>
        </div>
      </section>
        </>
      )}

      {/* ── BRAND STORY ──────────────────────────────────────────────────── */}
      <section className="bg-[#0a0a0a] text-[#F2EDE2] py-12 md:py-28 border-t border-white/5">
        <div className="container mx-auto px-4 grid grid-cols-1 lg:grid-cols-2 gap-16 items-center">
          <SlideIn from="left">
            <div className="relative flex items-center justify-center">
              {/* Keyhole brooch on dark bg */}
              <div className="w-full aspect-square max-w-sm mx-auto flex items-center justify-center overflow-hidden rounded-2xl">
                <motion.img
                  src={vaseEyesImg}
                  alt="ALTAMO"
                  loading="lazy"
                  decoding="async"
                  className="w-full h-full object-contain"
                  whileHover={{ scale: 1.03 }}
                  transition={{ duration: 0.6 }}
                />
              </div>
            </div>
          </SlideIn>

          <div className="max-w-xl">
            <FadeUp>
              <span className="text-[10px] uppercase tracking-[0.3em] text-white/35 mb-6 block">
                О нас
              </span>
            </FadeUp>
            <FadeUp delay={0.1}>
              <h2 className="font-serif text-4xl lg:text-5xl text-white mb-8 leading-tight">
                Возрождение традиций{' '}
                <span className="italic font-light">сервировки</span>
              </h2>
            </FadeUp>
            <FadeUp delay={0.2}>
              <p className="text-lg text-white/70 mb-6 font-light leading-relaxed">
                ALTAMO — это пространство, где прошлое встречается с настоящим. Мы верим,
                что старинные предметы не должны пылиться за стеклом витрин; они созданы
                для того, чтобы жить, украшать современные интерьеры и становиться частью
                новых семейных историй.
              </p>
            </FadeUp>
            <FadeUp delay={0.3}>
              <p className="text-base text-white/45 mb-10 font-light leading-relaxed">
                Наша миссия — находить уникальные артефакты ушедших эпох и возвращать им
                законное место на вашем столе.
              </p>
            </FadeUp>
            <FadeUp delay={0.4}>
              <div className="flex gap-4">
                <Link href="/about">
                  <Button
                    variant="outline"
                    className="rounded-none border-white/25 bg-transparent text-white/80 hover:bg-white/10 hover:text-white uppercase tracking-[0.2em] text-[10px] h-12 px-8"
                  >
                    История бренда
                  </Button>
                </Link>
                <Link href="/catalog">
                  <Button className="night-primary rounded-none bg-[#F3ECE0] text-[#504532] hover:bg-[#E9E0D2] uppercase tracking-[0.2em] text-[10px] h-12 px-8">
                    В каталог
                  </Button>
                </Link>
              </div>
            </FadeUp>
          </div>
        </div>
      </section>

      {/* ── NEWSLETTER CTA (temporarily hidden until real subscription backend is enabled) ── */}
      {false && (
      <section className="relative overflow-hidden">
        <div className="absolute inset-0 bg-[#050505]" />
        <FadeIn className="absolute inset-0 opacity-15">
          <img
            src={platesCollectionImg}
            alt=""
            aria-hidden
            loading="lazy"
            decoding="async"
            className="w-full h-full object-cover"
          />
        </FadeIn>
        <div className="relative z-10 container mx-auto px-4 py-24 text-center max-w-2xl">
          <FadeUp>
            <span className="text-white/30 text-[10px] uppercase tracking-[0.35em] block mb-6">
              Рассылка
            </span>
            <h2 className="font-serif text-4xl md:text-5xl text-white mb-6 leading-tight">
              Первыми узнавайте о{' '}
              <span className="italic font-light">редких поступлениях</span>
            </h2>
            <p className="text-white/70 font-light mb-10 leading-relaxed">
              Подпишитесь на письма ALTAMO — мы пишем редко, но по делу.
            </p>
            <div className="flex max-w-md mx-auto border border-white/40 bg-white/10 backdrop-blur-sm">
              <input
                type="email"
                placeholder="Электронная почта"
                className="bg-transparent border-none outline-none flex-1 px-6 py-4 text-sm text-white placeholder:text-white/55"
              />
              <button className="px-6 py-4 text-white text-[10px] uppercase tracking-[0.2em] transition-colors border-l border-white/40 bg-white/10 hover:bg-white/20 font-medium whitespace-nowrap">
                Подписаться
              </button>
            </div>
          </FadeUp>
        </div>
      </section>
      )}
    </Layout>
  );
}
