import { createRef } from "react";
import { render, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { Card, CardContent, CardFooter, CardHeader, CardTitle, cardVariants } from "./Card";
import * as barrel from ".";

const variants = ["default", "outline", "elevated", "muted"] as const;
const paddings = ["none", "sm", "md", "lg"] as const;

const classesOf = (el: Element) => (el.getAttribute("class") ?? "").split(/\s+/).filter(Boolean);
const hoverClassesOf = (el: Element) => classesOf(el).filter((c) => /(^|:)(hover|active):/.test(c));
const focusClassesOf = (el: Element) => classesOf(el).filter((c) => c.startsWith("focus-visible:"));
const sameClasses = (a: string, b: string) => expect(a.split(" ").sort()).toEqual(b.split(" ").sort());

// The tokens in tailwind.config.js, plus transparent for an invisible border.
const brandColors = [
  "primary",
  "secondary",
  "soft",
  "accent",
  "dark",
  "gray",
  "muted",
  "borderLight",
  "light",
  "red",
  "redLight",
  "transparent",
];
// Classes that start like a color but set a size, a width or no color at all.
const notAColor =
  /^(text-(xs|sm|base|lg|xl|\dxl|left|center|right)|border(-[xytblr])?(-\d)?|ring(-\d)?|ring-offset-\d|bg-none|shadow(-(sm|md|lg|xl|2xl|none))?)$/;

describe("Card", () => {
  describe("rendering", () => {
    it("renders an article by default, so screen readers announce it as one", () => {
      render(<Card>Streak</Card>);
      expect(screen.getByRole("article")).toHaveTextContent("Streak");
    });

    it("can be named by its title, so the article is announced with it", () => {
      render(
        <Card aria-labelledby="streak-title">
          <CardTitle id="streak-title">Weekly streak</CardTitle>
        </Card>,
      );
      expect(screen.getByRole("article", { name: "Weekly streak" })).toBeInTheDocument();
    });

    test.each(["section", "div"] as const)("renders a %s when asked", (as) => {
      render(
        <Card as={as} data-testid="card">
          Body
        </Card>,
      );
      expect(screen.getByTestId("card").tagName).toBe(as.toUpperCase());
      expect(screen.queryByRole("article")).not.toBeInTheDocument();
    });

    it("renders list items for cards in a list", () => {
      render(
        <ul>
          <Card as="li">One</Card>
          <Card as="li">Two</Card>
        </ul>,
      );
      expect(screen.getAllByRole("listitem")).toHaveLength(2);
    });

    it("renders a link with its href when the whole card goes somewhere", () => {
      render(
        <Card as="a" href="/lessons">
          Lessons
        </Card>,
      );
      expect(screen.getByRole("link", { name: "Lessons" })).toHaveAttribute("href", "/lessons");
    });

    it("falls back to the default variant and md padding, and isn't interactive", () => {
      render(<Card>Body</Card>);
      const card = screen.getByRole("article");
      expect(card).toHaveClass(
        "flex",
        "flex-col",
        "rounded-xl",
        "text-dark",
        "border",
        "border-borderLight",
        "bg-light",
        "shadow-sm",
        "p-4",
        "gap-3",
      );
      expect(card).not.toHaveClass("cursor-pointer");
    });

    it("wraps long words, like a username or a link, instead of letting them stick out", () => {
      render(
        <Card>
          <CardTitle>grandmaster_in_training_2026_endgame_specialist</CardTitle>
        </Card>,
      );
      // overflow-wrap is inherited, so the title and every other part wrap too.
      expect(screen.getByRole("article")).toHaveClass("break-words", "min-w-0");
    });

    test.each([
      ["default", ["border", "border-borderLight", "bg-light", "shadow-sm"]],
      ["outline", ["border-2", "border-dark", "bg-light"]],
      ["elevated", ["border", "border-transparent", "bg-light", "shadow-md"]],
      ["muted", ["border", "border-primary/20", "bg-soft", "bg-none"]],
    ] as const)("renders the %s variant", (variant, classes) => {
      render(<Card variant={variant}>Body</Card>);
      expect(screen.getByRole("article")).toHaveClass(...classes);
    });

    it("only gives the default and elevated variants a shadow", () => {
      for (const variant of variants) {
        const { unmount } = render(<Card variant={variant}>Body</Card>);
        const shadows = classesOf(screen.getByRole("article")).filter((c) => c.startsWith("shadow"));
        expect(shadows).toEqual(variant === "default" ? ["shadow-sm"] : variant === "elevated" ? ["shadow-md"] : []);
        unmount();
      }
    });

    it("keeps every background opaque, so the bg-soft chess pattern never shows through", () => {
      for (const variant of variants) {
        const { unmount } = render(<Card variant={variant}>Body</Card>);
        const card = screen.getByRole("article");
        const backgrounds = classesOf(card).filter((c) => c.startsWith("bg-") && c !== "bg-none");
        expect(backgrounds).toHaveLength(1);
        expect(backgrounds[0]).toMatch(/^bg-(light|soft)$/);
        unmount();
      }
    });

    it("drops the chess pattern image that bg-soft brings with it (index.css)", () => {
      render(<Card variant="muted">Body</Card>);
      expect(screen.getByRole("article")).toHaveClass("bg-soft", "bg-none");
    });

    test.each([
      ["none", ["p-0", "gap-0"]],
      ["sm", ["p-3", "gap-2"]],
      ["md", ["p-4", "gap-3"]],
      ["lg", ["p-6", "gap-4"]],
    ] as const)("renders %s padding, with the space between the parts to match", (padding, classes) => {
      render(<Card padding={padding}>Body</Card>);
      const card = screen.getByRole("article");
      expect(card).toHaveClass(...classes);
      // Only one padding and one gap, so they can't fight.
      expect(classesOf(card).filter((c) => /^p-\d/.test(c))).toEqual([classes[0]]);
      expect(classesOf(card).filter((c) => /^gap-\d/.test(c))).toEqual([classes[1]]);
    });

    it("combines every variant with every padding", () => {
      for (const variant of variants) {
        for (const padding of paddings) {
          const { unmount } = render(
            <Card variant={variant} padding={padding}>
              Body
            </Card>,
          );
          const card = screen.getByRole("article");
          sameClasses(card.getAttribute("class") ?? "", cardVariants({ variant, padding }));
          unmount();
        }
      }
    });

    it("sets displayName on every part, for React DevTools", () => {
      expect(Card.displayName).toBe("Card");
      expect(CardHeader.displayName).toBe("CardHeader");
      expect(CardTitle.displayName).toBe("CardTitle");
      expect(CardContent.displayName).toBe("CardContent");
      expect(CardFooter.displayName).toBe("CardFooter");
    });
  });

  describe("interactive", () => {
    it("has no hover, focus or pointer styles unless asked", () => {
      for (const variant of variants) {
        const { unmount } = render(<Card variant={variant}>Body</Card>);
        const card = screen.getByRole("article");
        expect(hoverClassesOf(card)).toEqual([]);
        expect(focusClassesOf(card)).toEqual([]);
        expect(card).not.toHaveClass("cursor-pointer", "transition");
        unmount();
      }
    });

    it("adds a pointer cursor, a hover lift and a visible focus ring", () => {
      render(<Card interactive>Body</Card>);
      expect(screen.getByRole("article")).toHaveClass(
        "cursor-pointer",
        "transition",
        "duration-200",
        "motion-safe:hover:-translate-y-0.5",
        "motion-safe:active:translate-y-0",
        "focus-visible:outline-none",
        "focus-visible:ring-2",
        "focus-visible:ring-dark",
        "focus-visible:ring-offset-2",
        "focus-visible:ring-offset-light",
      );
    });

    it("only moves when motion is allowed, and turns its transition off for reduced motion", () => {
      render(<Card interactive>Body</Card>);
      const card = screen.getByRole("article");
      const moves = classesOf(card).filter((c) => c.includes("translate"));
      expect(moves.length).toBeGreaterThan(0);
      for (const move of moves) expect(move.startsWith("motion-safe:")).toBe(true);
      expect(card).toHaveClass("motion-reduce:transition-none");
    });

    test.each([
      ["default", ["hover:border-dark", "hover:shadow-md"]],
      ["outline", ["hover:shadow-md"]],
      ["elevated", ["hover:shadow-lg"]],
      ["muted", ["hover:border-primary", "hover:shadow-md"]],
    ] as const)("gives the %s variant its own hover", (variant, classes) => {
      render(
        <Card variant={variant} interactive>
          Body
        </Card>,
      );
      const card = screen.getByRole("article");
      expect(card).toHaveClass(...classes);
      // One hover shadow per variant, never two fighting.
      expect(classesOf(card).filter((c) => c.startsWith("hover:shadow"))).toHaveLength(1);
    });

    it("keeps a link card in the Tab order with its focus ring, and is interactive by default", async () => {
      const user = userEvent.setup();
      render(
        <>
          <button type="button">Before</button>
          <Card as="a" href="/lessons/1">
            Opening principles
          </Card>
        </>,
      );
      const link = screen.getByRole("link", { name: "Opening principles" });
      expect(link).toHaveClass("cursor-pointer", "focus-visible:ring-2", "focus-visible:ring-dark");
      await user.tab();
      await user.tab();
      expect(link).toHaveFocus();
    });

    it("lets a link card turn the hover and focus styles off", () => {
      render(
        <Card as="a" href="/lessons" interactive={false}>
          Lessons
        </Card>,
      );
      const link = screen.getByRole("link", { name: "Lessons" });
      expect(hoverClassesOf(link)).toEqual([]);
      expect(focusClassesOf(link)).toEqual([]);
    });

    it("calls onClick when an interactive card is clicked", async () => {
      const user = userEvent.setup();
      const onClick = jest.fn();
      render(
        <Card interactive onClick={onClick}>
          Body
        </Card>,
      );
      await user.click(screen.getByRole("article"));
      expect(onClick).toHaveBeenCalledTimes(1);
    });

    it("doesn't add a tabIndex on its own, so cards with nothing to do stay out of the Tab order", () => {
      render(<Card interactive>Body</Card>);
      expect(screen.getByRole("article")).not.toHaveAttribute("tabindex");
    });

    it("can be made focusable like a button, and then shows its focus ring", async () => {
      const user = userEvent.setup();
      render(
        <Card as="div" interactive role="button" tabIndex={0} aria-label="Open puzzle">
          Puzzle 12
        </Card>,
      );
      await user.tab();
      const card = screen.getByRole("button", { name: "Open puzzle" });
      expect(card).toHaveFocus();
      expect(card).toHaveClass("focus-visible:ring-2");
    });
  });

  describe("className", () => {
    test.each([
      ["p-8", "p-4"],
      ["gap-6", "gap-3"],
      ["bg-secondary", "bg-light"],
      ["rounded-none", "rounded-xl"],
      ["shadow-lg", "shadow-sm"],
      ["border-primary", "border-borderLight"],
      ["flex-row", "flex-col"],
    ])("lets %s win over %s", (override, replaced) => {
      render(<Card className={override}>Body</Card>);
      const card = screen.getByRole("article");
      expect(card).toHaveClass(override);
      expect(card).not.toHaveClass(replaced);
    });

    it("keeps classes that don't clash", () => {
      render(<Card className="w-full max-w-sm">Body</Card>);
      expect(screen.getByRole("article")).toHaveClass("w-full", "max-w-sm", "bg-light", "p-4");
    });

    it("lets a className override a variant's interactive hover", () => {
      render(
        <Card interactive className="hover:shadow-none">
          Body
        </Card>,
      );
      const card = screen.getByRole("article");
      expect(card).toHaveClass("hover:shadow-none");
      expect(card).not.toHaveClass("hover:shadow-md");
    });

    it("merges className on every part, and the caller's class wins", () => {
      render(
        <Card>
          <CardHeader data-testid="header" className="gap-2">
            <CardTitle className="text-2xl">Title</CardTitle>
          </CardHeader>
          <CardContent data-testid="content" className="text-sm">
            Body
          </CardContent>
          <CardFooter data-testid="footer" className="justify-end">
            Actions
          </CardFooter>
        </Card>,
      );
      expect(screen.getByTestId("header")).toHaveClass("flex", "gap-2");
      expect(screen.getByTestId("header")).not.toHaveClass("gap-1");
      expect(screen.getByRole("heading", { name: "Title" })).toHaveClass("text-2xl", "font-bold");
      expect(screen.getByRole("heading", { name: "Title" })).not.toHaveClass("text-lg");
      expect(screen.getByTestId("content")).toHaveClass("text-sm");
      expect(screen.getByTestId("content")).not.toHaveClass("text-base");
      expect(screen.getByTestId("footer")).toHaveClass("justify-end", "flex", "items-center");
    });
  });

  describe("refs", () => {
    it("forwards the ref to the article", () => {
      const ref = createRef<HTMLElement>();
      render(<Card ref={ref}>Body</Card>);
      expect(ref.current).toBe(screen.getByRole("article"));
    });

    test.each(["section", "div", "li"] as const)("forwards the ref to a %s", (as) => {
      const ref = createRef<HTMLElement>();
      render(
        <Card as={as} ref={ref}>
          Body
        </Card>,
      );
      expect(ref.current?.tagName).toBe(as.toUpperCase());
    });

    it("forwards the ref to a link card", () => {
      const ref = createRef<HTMLElement>();
      render(
        <Card as="a" href="/lessons" ref={ref}>
          Lessons
        </Card>,
      );
      expect(ref.current).toBeInstanceOf(HTMLAnchorElement);
      expect(ref.current).toBe(screen.getByRole("link"));
    });

    it("forwards the ref on every part", () => {
      const header = createRef<HTMLDivElement>();
      const title = createRef<HTMLHeadingElement>();
      const content = createRef<HTMLDivElement>();
      const footer = createRef<HTMLDivElement>();
      render(
        <Card>
          <CardHeader ref={header}>
            <CardTitle ref={title}>Title</CardTitle>
          </CardHeader>
          <CardContent ref={content}>Body</CardContent>
          <CardFooter ref={footer}>Actions</CardFooter>
        </Card>,
      );
      expect(header.current).toBeInstanceOf(HTMLDivElement);
      expect(title.current).toBe(screen.getByRole("heading", { name: "Title" }));
      expect(content.current).toHaveTextContent("Body");
      expect(footer.current).toHaveTextContent("Actions");
    });
  });

  describe("passthrough props", () => {
    it("passes HTML attributes and handlers on to the element", async () => {
      const user = userEvent.setup();
      const onMouseEnter = jest.fn();
      render(
        <Card id="mentor-1" data-testid="mentor" aria-label="Mentor Sam" title="Sam" onMouseEnter={onMouseEnter}>
          Sam
        </Card>,
      );
      const card = screen.getByTestId("mentor");
      expect(card).toHaveAttribute("id", "mentor-1");
      expect(card).toHaveAttribute("title", "Sam");
      expect(screen.getByRole("article", { name: "Mentor Sam" })).toBe(card);
      await user.hover(card);
      expect(onMouseEnter).toHaveBeenCalledTimes(1);
    });

    it("passes link attributes on to a link card", () => {
      render(
        <Card as="a" href="https://ystemandchess.com" target="_blank" rel="noreferrer">
          Y STEM and Chess
        </Card>,
      );
      const link = screen.getByRole("link", { name: "Y STEM and Chess" });
      expect(link).toHaveAttribute("target", "_blank");
      expect(link).toHaveAttribute("rel", "noreferrer");
    });

    it("never passes its own props (variant, padding, interactive, as) to the DOM", () => {
      render(
        <Card variant="outline" padding="lg" interactive as="section">
          Body
        </Card>,
      );
      const card = screen.getByText("Body");
      for (const name of ["variant", "padding", "interactive", "as"]) expect(card).not.toHaveAttribute(name);
    });

    it("passes attributes on to every part", () => {
      render(
        <Card>
          <CardHeader id="h" data-testid="header" />
          <CardTitle id="t">Title</CardTitle>
          <CardContent id="c" data-testid="content" />
          <CardFooter id="f" data-testid="footer" />
        </Card>,
      );
      expect(screen.getByTestId("header")).toHaveAttribute("id", "h");
      expect(screen.getByRole("heading")).toHaveAttribute("id", "t");
      expect(screen.getByTestId("content")).toHaveAttribute("id", "c");
      expect(screen.getByTestId("footer")).toHaveAttribute("id", "f");
    });
  });

  describe("parts", () => {
    it("renders the title as an h3 by default", () => {
      render(<CardTitle>Weekly streak</CardTitle>);
      expect(screen.getByRole("heading", { level: 3, name: "Weekly streak" })).toHaveClass(
        "text-lg",
        "font-bold",
        "leading-tight",
        "text-dark",
      );
    });

    test.each([
      ["h2", 2],
      ["h4", 4],
      ["h5", 5],
      ["h6", 6],
    ] as const)("renders the title as an %s when asked", (as, level) => {
      render(<CardTitle as={as}>Title</CardTitle>);
      expect(screen.getByRole("heading", { level, name: "Title" })).toBeInTheDocument();
    });

    it("renders the header, content and footer as divs with their layout", () => {
      render(
        <>
          <CardHeader data-testid="header" />
          <CardContent data-testid="content" />
          <CardFooter data-testid="footer" />
        </>,
      );
      expect(screen.getByTestId("header").tagName).toBe("DIV");
      expect(screen.getByTestId("header")).toHaveClass("flex", "flex-col", "gap-1");
      expect(screen.getByTestId("content").tagName).toBe("DIV");
      expect(screen.getByTestId("content")).toHaveClass("min-w-0", "text-base");
      expect(screen.getByTestId("footer").tagName).toBe("DIV");
      expect(screen.getByTestId("footer")).toHaveClass("mt-auto", "flex", "flex-wrap", "items-center", "gap-2");
    });

    it("puts a full card together in reading order", () => {
      render(
        <Card aria-labelledby="mentor-name">
          <CardHeader>
            <CardTitle id="mentor-name">Sam Lee</CardTitle>
            <p>Endgames</p>
          </CardHeader>
          <CardContent>Next lesson Thursday</CardContent>
          <CardFooter>
            <button type="button">Message</button>
          </CardFooter>
        </Card>,
      );
      const card = screen.getByRole("article", { name: "Sam Lee" });
      expect(card).toHaveTextContent(/^Sam LeeEndgamesNext lesson ThursdayMessage$/);
      expect(screen.getByRole("button", { name: "Message" })).toBeInTheDocument();
    });

    it("leaves the spacing between parts to the card's gap: no margins, except the footer's mt-auto", () => {
      render(
        <>
          <CardHeader data-testid="header" />
          <CardTitle>Title</CardTitle>
          <CardContent data-testid="content" />
          <CardFooter data-testid="footer" />
        </>,
      );
      const margins = (el: Element) => classesOf(el).filter((c) => /^-?m[trblxy]?-/.test(c));
      expect(margins(screen.getByTestId("header"))).toEqual([]);
      expect(margins(screen.getByRole("heading"))).toEqual([]);
      expect(margins(screen.getByTestId("content"))).toEqual([]);
      expect(margins(screen.getByTestId("footer"))).toEqual(["mt-auto"]);
    });
  });

  describe("cardVariants", () => {
    it("gives the same classes as a default Card", () => {
      render(<Card>Body</Card>);
      sameClasses(screen.getByRole("article").getAttribute("class") ?? "", cardVariants());
    });

    it("styles a router link like an interactive card", () => {
      render(
        <a href="/lessons" className={cardVariants({ variant: "elevated", padding: "lg", interactive: true })}>
          Lessons
        </a>,
      );
      expect(screen.getByRole("link", { name: "Lessons" })).toHaveClass(
        "bg-light",
        "shadow-md",
        "p-6",
        "cursor-pointer",
        "hover:shadow-lg",
        "focus-visible:ring-2",
      );
    });

    it("gives one padding, one gap and one hover shadow, never two that clash", () => {
      for (const variant of variants) {
        for (const padding of paddings) {
          const classes = cardVariants({ variant, padding, interactive: true }).split(" ");
          expect(classes.filter((c) => /^p-\d/.test(c))).toHaveLength(1);
          expect(classes.filter((c) => /^gap-\d/.test(c))).toHaveLength(1);
          expect(classes.filter((c) => c.startsWith("hover:shadow"))).toHaveLength(1);
        }
      }
    });
  });

  it("is exported from the folder's index", () => {
    expect(barrel.Card).toBe(Card);
    expect(barrel.CardHeader).toBe(CardHeader);
    expect(barrel.CardTitle).toBe(CardTitle);
    expect(barrel.CardContent).toBe(CardContent);
    expect(barrel.CardFooter).toBe(CardFooter);
    expect(barrel.cardVariants).toBe(cardVariants);
  });

  it("uses brand tokens only: no inline styles, hex values or bracket classes", () => {
    const check = (el: Element) => {
      expect(el).not.toHaveAttribute("style");
      expect(el.getAttribute("class") ?? "").not.toMatch(/\[|#/);
      for (const cls of classesOf(el)) {
        const base = cls.split(":").pop() ?? "";
        if (!/^(bg|text|border|ring|ring-offset)-/.test(base) || notAColor.test(base)) continue;
        const color = base.replace(/^(ring-offset|bg|text|border|ring)-/, "").split("/")[0];
        expect(brandColors).toContain(color);
      }
    };
    for (const variant of variants) {
      for (const padding of paddings) {
        for (const interactive of [false, true]) {
          const { unmount } = render(
            <Card variant={variant} padding={padding} interactive={interactive}>
              <CardHeader data-testid="part">
                <CardTitle>Title</CardTitle>
              </CardHeader>
              <CardContent data-testid="part">Body</CardContent>
              <CardFooter data-testid="part">Actions</CardFooter>
            </Card>,
          );
          check(screen.getByRole("article"));
          check(screen.getByRole("heading"));
          screen.getAllByTestId("part").forEach(check);
          unmount();
        }
      }
    }
  });
});
