import Image from "next/image";
import Link from "next/link";
import hero from "@/public/hero.webp";
import { PagerDots } from "@/components/PagerDots";
import { PhoneCard } from "@/components/PhoneCard";
import { WELCOME } from "@/lib/copy";

export default function WelcomePage() {
  return (
    <PhoneCard>
      <div className="relative min-h-0 flex-1 bg-hero min-[476px]:h-[444px] min-[476px]:flex-none">
        <Image
          src={hero}
          alt="A student in yellow headphones writes in a notebook beside a laptop and a stack of books"
          priority
          sizes="390px"
          className="absolute inset-x-0 top-0 h-full w-full object-cover object-top min-[476px]:h-auto"
        />
      </div>
      <section className="relative z-10 -mt-[49px] flex flex-col items-center rounded-t-sheet bg-white px-4 pb-[max(2.5rem,env(safe-area-inset-bottom))] pt-[21px] min-[476px]:h-[343px] min-[476px]:pb-0">
        <PagerDots current={1} total={3} />
        <h1 className="mt-7 w-[240px] text-center text-balance font-display text-2xl leading-9 font-bold tracking-[0.01em] text-title">
          {WELCOME.title}
        </h1>
        <p className="mt-[7.5px] max-w-[328px] text-center font-body text-[13px] leading-[18.2px] tracking-[-0.01em] text-ink">
          {WELCOME.body}
        </p>
        <Link
          href="/subjects"
          className="mt-[35.4px] flex h-[69px] w-[204px] items-center justify-center rounded-[35px] bg-brand font-display text-[22px] leading-none tracking-[-0.035em] text-white outline-offset-4 focus-visible:outline-3 focus-visible:outline-brand"
        >
          {WELCOME.cta}
        </Link>
      </section>
    </PhoneCard>
  );
}
