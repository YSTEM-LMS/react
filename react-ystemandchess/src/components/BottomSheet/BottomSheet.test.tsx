import { render, screen, fireEvent, waitFor } from "@testing-library/react";
import { BottomSheet } from "./BottomSheet";

describe("BottomSheet", () => {
  const mockOnClose = jest.fn();

  beforeEach(() => {
    mockOnClose.mockClear();
    // Reset window size
    Object.defineProperty(window, "innerWidth", {
      writable: true,
      value: 400,
    });
  });

  afterEach(() => {
    document.body.style.overflow = "";
  });

  describe("Rendering", () => {
    it("should render content when mounted", () => {
      render(
        <BottomSheet onClose={mockOnClose}>
          Test Content
        </BottomSheet>
      );

      expect(screen.getByText("Test Content")).toBeInTheDocument();
    });

    it("should apply custom className", () => {
      const { container } = render(
        <BottomSheet onClose={mockOnClose} className="custom-class">
          Content
        </BottomSheet>
      );

      const sheet = container.querySelector("[data-testid='bottom-sheet']");
      expect(sheet).toHaveClass("custom-class");
    });
  });

  describe("Mobile Behavior", () => {
    beforeEach(() => {
      Object.defineProperty(window, "innerWidth", {
        writable: true,
        value: 400,
      });
    });

    it("should render bottom sheet on mobile viewport", () => {
      const { container } = render(
        <BottomSheet onClose={mockOnClose}>
          Mobile Content
        </BottomSheet>
      );

      const sheet = container.querySelector("[data-testid='bottom-sheet']");
      expect(sheet).toBeInTheDocument();
      expect(sheet).toHaveClass("rounded-t-3xl");
    });

    it("should show handle bar on mobile", () => {
      const { container } = render(
        <BottomSheet onClose={mockOnClose}>
          Content
        </BottomSheet>
      );

      const handleBar = container.querySelector(".h-1.w-10.rounded-full");
      expect(handleBar).toBeInTheDocument();
    });

    it("should close when overlay clicked on mobile with closeOnOverlayClick=true", async () => {
      const { container } = render(
        <BottomSheet onClose={mockOnClose} closeOnOverlayClick={true}>
          Content
        </BottomSheet>
      );

      const overlay = container.querySelector("[data-testid='bottom-sheet-overlay']");
      if (overlay) {
        fireEvent.click(overlay);
        await waitFor(() => expect(mockOnClose).toHaveBeenCalled());
      }
    });

    it("should not close when overlay clicked if closeOnOverlayClick=false", () => {
      const { container } = render(
        <BottomSheet onClose={mockOnClose} closeOnOverlayClick={false}>
          Content
        </BottomSheet>
      );

      const overlay = container.querySelector("[data-testid='bottom-sheet-overlay']");
      if (overlay) {
        fireEvent.click(overlay);
        expect(mockOnClose).not.toHaveBeenCalled();
      }
    });
  });

  describe("Keyboard Interaction", () => {
    it("should close when Escape key is pressed", async () => {
      render(
        <BottomSheet onClose={mockOnClose}>
          Content
        </BottomSheet>
      );

      fireEvent.keyDown(document, { key: "Escape" });

      await waitFor(() => {
        expect(mockOnClose).toHaveBeenCalled();
      });
    });

    it("should not close on other keys", () => {
      render(
        <BottomSheet onClose={mockOnClose}>
          Content
        </BottomSheet>
      );

      fireEvent.keyDown(document, { key: "Enter" });
      expect(mockOnClose).not.toHaveBeenCalled();
    });
  });

  describe("Scroll Lock", () => {
    it("should lock body scroll when mounted", () => {
      render(
        <BottomSheet onClose={mockOnClose}>
          Content
        </BottomSheet>
      );

      expect(document.body.style.overflow).toBe("hidden");
    });

    it("should unlock body scroll when unmounted", () => {
      const { unmount } = render(
        <BottomSheet onClose={mockOnClose}>
          Content
        </BottomSheet>
      );

      expect(document.body.style.overflow).toBe("hidden");
      unmount();
      expect(document.body.style.overflow).not.toBe("hidden");
    });
  });

  describe("Accessibility", () => {
    it("should have aria-hidden on handle bar", () => {
      const { container } = render(
        <BottomSheet onClose={mockOnClose}>
          Content
        </BottomSheet>
      );

      const handleBar = container.querySelector('[aria-hidden="true"]');
      expect(handleBar).toBeInTheDocument();
    });
  });
});
