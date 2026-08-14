import React, { useRef } from 'react';
import { motion, useScroll, useTransform, useInView } from 'framer-motion';
import { Layout } from '@/components/layout';
import { ProductCard } from '@/components/product-card';
import products from '@/data/products.json';
import { Button } from '@/components/ui/button';
import { Link } from 'wouter';

// Hero & atmospheric
import heroImg from '@assets/IMG_7231_1786577335236.jpeg';
import keyholePlatesImg from '@assets/66a1acd36dde2b9954603d1fabb9c401badd09f4_1783679793165.webp';
import platesCollectionImg from '@assets/8c27f3e260a41a3a3362919afe04c61d1e3be61a_1783679793164.webp';

// Vases
import vaseBlueBlackImg from '@assets/60474dc4c92fe280abcfb7069a03e2c2fbf109fa_1783679793165.webp';
import vaseCreamBlackImg from '@assets/b1e4948aa9a2850cf7cc86852a174a865882b8b8_1783679793165.webp';
import teacupBlackImg from '@assets/4b981288a3538c2b778516b210d4117c70ff680f_1783679793164.webp';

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

// ─── Home Page ───────────────────────────────────────────────────────────────

export default function Home() {
  const featuredProducts = products.slice(0, 4);

  // Hero parallax
  const heroRef = useRef(null);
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
        className="relative h-screen min-h-[600px] overflow-hidden flex items-center justify-center -mt-24"
      >
        {/* Video background */}
        <div className="absolute inset-0 z-0">
          <video
            autoPlay
            muted
            loop
            playsInline
            className="w-full h-full object-cover"
            style={{ objectPosition: 'center center' }}
          >
            <source src="/hero2.mp4" type="video/mp4" />
          </video>
          <div className="absolute inset-0 bg-black/30" />
        </div>

        {/* Liquid glass text card */}
        <motion.div
          className="relative z-10 text-center px-8 py-12 md:px-16 md:py-16 max-w-3xl mx-4 glass"
          style={{ opacity: heroOpacity }}
          initial={{ opacity: 0, y: 30, scale: 0.98 }}
          animate={{ opacity: 1, y: 0, scale: 1 }}
          transition={{ duration: 1.2, ease: [0.25, 0.1, 0.25, 1], delay: 0.2 }}
        >
          <motion.span
            className="uppercase tracking-[0.2em] md:tracking-[0.35em] text-[9px] md:text-xs mb-6 block text-white/60 text-center w-full"
            style={{ fontFamily: "'AltamoForum', 'Forum', serif", fontWeight: 400 }}
            initial={{ opacity: 0 }}
            animate={{ opacity: 1 }}
            transition={{ delay: 0.6, duration: 1 }}
          >
            Основано в MMXXV
          </motion.span>
          <motion.h1
            className="text-4xl md:text-6xl lg:text-7xl text-white mb-8"
            style={{ fontFamily: "'AltamoCormorant', 'Cormorant Garamond', serif", lineHeight: '85%' }}
            initial={{ opacity: 0, y: 20 }}
            animate={{ opacity: 1, y: 0 }}
            transition={{ delay: 0.5, duration: 1, ease: [0.25, 0.1, 0.25, 1] }}
          >
            <span style={{ fontFamily: "'AltamoCormorant', 'Cormorant Garamond', serif", fontWeight: 300, fontStyle: 'normal', display: 'block', marginBottom: '0.15em' }}>Красота,</span>
            <em style={{ fontFamily: "'AltamoCormorant', 'Cormorant Garamond', serif", fontWeight: 500, fontStyle: 'italic', display: 'block', whiteSpace: 'nowrap' }}>пережившая время</em>
          </motion.h1>
          <motion.p
            className="text-base md:text-lg text-white/80 mb-10 leading-[110%] text-center mx-auto max-w-sm md:max-w-md"
            style={{ fontFamily: "'AltamoForum', 'Forum', serif", fontWeight: 400, textWrap: 'balance' }}
            initial={{ opacity: 0 }}
            animate={{ opacity: 1 }}
            transition={{ delay: 0.8, duration: 1 }}
          >
            Редкие предметы с историей для ценителей.
          </motion.p>
          <motion.div
            initial={{ opacity: 0, y: 10 }}
            animate={{ opacity: 1, y: 0 }}
            transition={{ delay: 1.0, duration: 0.8 }}
          >
            <Link href="/catalog">
              <Button
                className="h-13 px-10 text-xs uppercase tracking-[0.2em] rounded-none bg-white text-black hover:bg-white/90"
                style={{ fontFamily: "'AltamoForum', 'Forum', serif", fontWeight: 400 }}
              >
                Смотреть коллекцию
              </Button>
            </Link>
          </motion.div>
        </motion.div>

        {/* Scroll indicator */}
        <motion.div
          className="absolute bottom-8 left-1/2 -translate-x-1/2 z-10 flex flex-col items-center gap-2"
          initial={{ opacity: 0 }}
          animate={{ opacity: 1 }}
          transition={{ delay: 1.5, duration: 1 }}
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
              'Серебряные приборы',
              '✦',
              'Редкие находки',
              '✦',
              'Коллекционные вазы',
              '✦',
              'Ювелирный декор',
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
            className="absolute inset-0 w-full h-full object-cover"
          />
          <div className="absolute inset-0 bg-black/20" />
        </SlideIn>
        <div className="bg-[#0c0c0c] flex items-center px-8 py-10 lg:px-20 lg:py-20 order-1 lg:order-2">
          <div className="max-w-lg">
            <FadeUp delay={0.1}>
              <span
                className="text-white/30 text-[10px] uppercase tracking-[0.3em] mb-8 block"
                style={{ fontFamily: "'AltamoForum', 'Forum', serif" }}
              >
                Дух коллекции
              </span>
            </FadeUp>
            <FadeUp delay={0.2}>
              <h2
                className="text-4xl md:text-5xl text-white mb-8"
                style={{ fontFamily: "'AltamoCormorant', 'Cormorant Garamond', serif", lineHeight: '85%' }}
              >
                <span style={{ fontWeight: 300, display: 'block', marginBottom: '0.15em' }}>Сквозь замочную скважину</span>
                <em style={{ fontWeight: 500, fontStyle: 'italic' }}>времени</em>
              </h2>
            </FadeUp>
            <FadeUp delay={0.3}>
              <p
                className="text-white/55 text-lg leading-[110%] mb-6"
                style={{ fontFamily: "'AltamoForum', 'Forum', serif", fontWeight: 400 }}
              >
                Каждый предмет из нашего собрания несёт в себе взгляд ушедшей эпохи. Мы
                находим их в закрытых частных коллекциях, на аукционах старых домов,
                в семейных особняках — там, куда не добирается время.
              </p>
            </FadeUp>
            <FadeUp delay={0.4}>
              <p
                className="text-white/40 text-base leading-[110%] mb-10"
                style={{ fontFamily: "'AltamoForum', 'Forum', serif", fontWeight: 400 }}
              >
                Традиция «lover's eye» — миниатюрных портретов глаза на ювелирных изделиях — 
                возникла в Георгианской Англии как знак тайной любви. ALTAMO возрождает этот язык.
              </p>
            </FadeUp>
            <FadeUp delay={0.5}>
              <Link href="/catalog">
                <Button
                  variant="outline"
                  className="rounded-none border-white/20 text-white/70 hover:bg-white/10 hover:text-white uppercase tracking-[0.2em] text-[10px] h-12 px-8"
                  style={{ fontFamily: "'AltamoForum', 'Forum', serif", fontWeight: 400 }}
                >
                  Изучить коллекцию
                </Button>
              </Link>
            </FadeUp>
          </div>
        </div>
      </section>

      {/* ── FEATURED PRODUCTS ────────────────────────────────────────────── */}
      <section className="py-12 md:py-28 container mx-auto px-4">
        <FadeUp>
          <div className="flex flex-col md:flex-row justify-between items-start md:items-end mb-16 gap-6">
            <div>
              <span className="text-[10px] uppercase tracking-[0.3em] text-muted-foreground/60 block mb-4">
                Новые поступления
              </span>
              <h2 className="font-serif text-4xl md:text-5xl">Выбор куратора</h2>
            </div>
            <Link href="/catalog">
              <Button
                variant="outline"
                className="rounded-none uppercase tracking-[0.2em] text-[10px] h-12 px-8 shrink-0"
              >
                Все поступления
              </Button>
            </Link>
          </div>
        </FadeUp>

        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-6">
          {featuredProducts.map((product, i) => (
            <motion.div
              key={product.id}
              initial={{ opacity: 0, y: 40 }}
              whileInView={{ opacity: 1, y: 0 }}
              viewport={{ once: true, margin: '-60px' }}
              transition={{ duration: 0.8, delay: i * 0.12, ease: [0.25, 0.1, 0.25, 1] }}
            >
              <ProductCard product={product} />
            </motion.div>
          ))}
        </div>
      </section>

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
              src: teacupBlackImg,
              title: 'Фарфоровые Чашки',
              sub: 'Коллекция «Дворцовые тайны»',
              delay: 0,
            },
            {
              src: vaseBlueBlackImg,
              title: 'Фаянс и Кобальт',
              sub: 'Коллекция «Синяя птица»',
              delay: 0.12,
            },
            {
              src: vaseCreamBlackImg,
              title: 'Портретные Вазы',
              sub: 'Коллекция «Взгляд сквозь время»',
              delay: 0.24,
            },
          ].map(({ src, title, sub, delay }) => (
            <motion.div
              key={title}
              className="relative overflow-hidden aspect-[3/4] group cursor-pointer"
              initial={{ opacity: 0 }}
              whileInView={{ opacity: 1 }}
              viewport={{ once: true, margin: '-80px' }}
              transition={{ duration: 1.1, delay }}
            >
              <motion.img
                src={src}
                alt={title}
                className="absolute inset-0 w-full h-full object-cover"
                whileHover={{ scale: 1.05 }}
                transition={{ duration: 0.8, ease: [0.25, 0.1, 0.25, 1] }}
              />
              <div className="absolute inset-0 bg-gradient-to-t from-black/70 via-black/20 to-transparent" />
              <div className="absolute bottom-0 left-0 right-0 p-8">
                <motion.div
                  initial={{ y: 10, opacity: 0 }}
                  whileInView={{ y: 0, opacity: 1 }}
                  viewport={{ once: true }}
                  transition={{ duration: 0.7, delay: delay + 0.3 }}
                >
                  <p className="text-white/40 text-[9px] uppercase tracking-[0.3em] mb-2">
                    {sub}
                  </p>
                  <h3 className="font-serif text-2xl text-white">{title}</h3>
                </motion.div>
              </div>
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
                    className="max-h-56 object-contain drop-shadow-[0_20px_40px_rgba(200,160,50,0.2)]"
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

      {/* ── BRAND STORY ──────────────────────────────────────────────────── */}
      <section className="bg-background py-12 md:py-28">
        <div className="container mx-auto px-4 grid grid-cols-1 lg:grid-cols-2 gap-16 items-center">
          <SlideIn from="left">
            <div className="relative flex items-center justify-center">
              {/* Keyhole brooch on dark bg */}
              <div className="w-full aspect-square max-w-sm mx-auto flex items-center justify-center overflow-hidden rounded-2xl">
                <motion.img
                  src={vaseEyesImg}
                  alt="ALTAMO"
                  className="w-full h-full object-contain"
                  whileHover={{ scale: 1.03 }}
                  transition={{ duration: 0.6 }}
                />
              </div>
            </div>
          </SlideIn>

          <div className="max-w-xl">
            <FadeUp>
              <span className="text-[10px] uppercase tracking-[0.3em] text-muted-foreground/60 mb-6 block">
                О нас
              </span>
            </FadeUp>
            <FadeUp delay={0.1}>
              <h2 className="font-serif text-4xl lg:text-5xl mb-8 leading-tight">
                Возрождение традиций{' '}
                <span className="italic font-light">сервировки</span>
              </h2>
            </FadeUp>
            <FadeUp delay={0.2}>
              <p className="text-lg text-foreground/70 mb-6 font-light leading-relaxed">
                ALTAMO — это пространство, где прошлое встречается с настоящим. Мы верим,
                что старинные предметы не должны пылиться за стеклом витрин; они созданы
                для того, чтобы жить, украшать современные интерьеры и становиться частью
                новых семейных историй.
              </p>
            </FadeUp>
            <FadeUp delay={0.3}>
              <p className="text-base text-foreground/50 mb-10 font-light leading-relaxed">
                Наша миссия — находить уникальные артефакты ушедших эпох и возвращать им
                законное место на вашем столе.
              </p>
            </FadeUp>
            <FadeUp delay={0.4}>
              <div className="flex gap-4">
                <Link href="/about">
                  <Button
                    variant="outline"
                    className="rounded-none uppercase tracking-[0.2em] text-[10px] h-12 px-8"
                  >
                    История бренда
                  </Button>
                </Link>
                <Link href="/catalog">
                  <Button className="rounded-none bg-primary text-primary-foreground uppercase tracking-[0.2em] text-[10px] h-12 px-8">
                    В каталог
                  </Button>
                </Link>
              </div>
            </FadeUp>
          </div>
        </div>
      </section>

      {/* ── NEWSLETTER CTA ───────────────────────────────────────────────── */}
      <section className="relative overflow-hidden">
        <div className="absolute inset-0 bg-[#050505]" />
        <FadeIn className="absolute inset-0 opacity-15">
          <img
            src={platesCollectionImg}
            alt=""
            aria-hidden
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
                placeholder="Ваш Email"
                className="bg-transparent border-none outline-none flex-1 px-6 py-4 text-sm text-white placeholder:text-white/55"
              />
              <button className="px-6 py-4 text-white text-[10px] uppercase tracking-[0.2em] transition-colors border-l border-white/40 bg-white/10 hover:bg-white/20 font-medium whitespace-nowrap">
                Подписаться
              </button>
            </div>
          </FadeUp>
        </div>
      </section>
    </Layout>
  );
}
