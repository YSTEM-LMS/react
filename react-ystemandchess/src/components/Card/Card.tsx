import { createElement, forwardRef } from "react";
import type { AnchorHTMLAttributes, HTMLAttributes, ReactNode } from "react";
import { cva, type VariantProps } from "class-variance-authority";
import { cn } from "../../core/utils/cn";

// Every variant has an opaque background, so a card reads the same on a plain
// page and on the bg-soft chess pattern. Dark text on bg-light is 15.7:1 and on
// bg-soft 14.2:1. The focus ring is dark with a light gap, like Button's.
// break-words wraps a long name or link inside the card instead of letting it
// stick out on a phone.
const cardStyles = cva("flex min-w-0 flex-col break-words rounded-xl text-dark", {
  variants: {
    variant: {
      default: "border border-borderLight bg-light shadow-sm",
      outline: "border-2 border-dark bg-light",
      elevated: "border border-transparent bg-light shadow-md",
      // bg-soft also brings the chess pattern image (index.css), so bg-none
      // keeps just the color. The faint green border, like StatCard's
      // highlighted card, keeps its edge on the page, which is bg-soft too.
      muted: "border border-primary/20 bg-soft bg-none",
    },
    // The padding also sets the space between the parts (header, content,
    // footer), so they stay in proportion.
    padding: {
      none: "gap-0 p-0",
      sm: "gap-2 p-3",
      md: "gap-3 p-4",
      lg: "gap-4 p-6",
    },
    interactive: {
      true: [
        "cursor-pointer transition duration-200 motion-reduce:transition-none",
        // Lifts a little on hover, like the Undo and Reset tiles on the Play
        // the Computer page, but only when motion is allowed.
        "motion-safe:hover:-translate-y-0.5 motion-safe:active:translate-y-0",
        "focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-dark focus-visible:ring-offset-2 focus-visible:ring-offset-light",
      ],
      false: "",
    },
  },
  compoundVariants: [
    { interactive: true, variant: "default", className: "hover:border-dark hover:shadow-md" },
    { interactive: true, variant: "outline", className: "hover:shadow-md" },
    { interactive: true, variant: "elevated", className: "hover:shadow-lg" },
    { interactive: true, variant: "muted", className: "hover:border-primary hover:shadow-md" },
  ],
  defaultVariants: {
    variant: "default",
    padding: "md",
    interactive: false,
  },
});

type CardStyleProps = VariantProps<typeof cardStyles>;

// The card classes on their own, for something that should look like a card,
// like a router link: <Link to="/lessons" className={cardVariants({ interactive: true })}>
export function cardVariants(props: CardStyleProps = {}): string {
  return cn(cardStyles(props));
}

interface CardBaseProps {
  variant?: CardStyleProps["variant"];
  padding?: CardStyleProps["padding"];
  // Hover lift, pointer cursor and a focus ring, for a card people click.
  // On by default when the card is a link.
  interactive?: boolean;
  children?: ReactNode;
}

// A card is an <article> unless you pick another element: a <section>, a
// plain <div>, or an <li> when the cards are in a list.
type CardElementProps = CardBaseProps &
  HTMLAttributes<HTMLElement> & {
    as?: "article" | "section" | "div" | "li";
  };

// The whole card as a link. It needs an href, so it can be focused with Tab.
// Don't put buttons or other links inside it: a link can't hold another
// control. A card with its own buttons stays an article with a link in it.
type CardLinkProps = CardBaseProps &
  AnchorHTMLAttributes<HTMLAnchorElement> & {
    as: "a";
    href: string;
  };

export type CardProps = CardElementProps | CardLinkProps;

export const Card = forwardRef<HTMLElement, CardProps>(function Card(
  { as = "article", variant, padding, interactive, className, ...rest },
  ref,
) {
  return createElement(as, {
    ...rest,
    ref,
    className: cn(cardStyles({ variant, padding, interactive: interactive ?? as === "a" }), className),
  });
});

Card.displayName = "Card";

// The title and anything that goes with it, like a date or a badge.
export const CardHeader = forwardRef<HTMLDivElement, HTMLAttributes<HTMLDivElement>>(function CardHeader(
  { className, ...rest },
  ref,
) {
  return <div ref={ref} className={cn("flex flex-col gap-1", className)} {...rest} />;
});

CardHeader.displayName = "CardHeader";

export interface CardTitleProps extends HTMLAttributes<HTMLHeadingElement> {
  // An h3 by default. Pick the level that fits the page's headings.
  as?: "h2" | "h3" | "h4" | "h5" | "h6";
}

export const CardTitle = forwardRef<HTMLHeadingElement, CardTitleProps>(function CardTitle(
  { as: Heading = "h3", className, ...rest },
  ref,
) {
  return <Heading ref={ref} className={cn("text-lg font-bold leading-tight text-dark", className)} {...rest} />;
});

CardTitle.displayName = "CardTitle";

export const CardContent = forwardRef<HTMLDivElement, HTMLAttributes<HTMLDivElement>>(function CardContent(
  { className, ...rest },
  ref,
) {
  return <div ref={ref} className={cn("min-w-0 text-base", className)} {...rest} />;
});

CardContent.displayName = "CardContent";

// Actions at the bottom of the card. mt-auto keeps them at the bottom when
// cards in the same row are stretched to the same height.
export const CardFooter = forwardRef<HTMLDivElement, HTMLAttributes<HTMLDivElement>>(function CardFooter(
  { className, ...rest },
  ref,
) {
  return <div ref={ref} className={cn("mt-auto flex flex-wrap items-center gap-2", className)} {...rest} />;
});

CardFooter.displayName = "CardFooter";
