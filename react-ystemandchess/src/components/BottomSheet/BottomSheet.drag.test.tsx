import React from "react";
import { render } from "@testing-library/react";
import { BottomSheet } from "./BottomSheet";

// Capture the onDragEnd handler BottomSheet hands to the draggable sheet so the
// swipe-to-close logic can be exercised with framer-motion's real (event, info)
// callback signature. jsdom cannot simulate a real drag gesture.
const mockDrag: { onDragEnd?: (event: unknown, info: unknown) => void } = {};

jest.mock("framer-motion", () => {
  const React = require("react");
  const MotionDiv = React.forwardRef((props: any, ref: any) => {
    const {
      onDragEnd,
      drag,
      dragElastic,
      dragConstraints,
      initial,
      animate,
      exit,
      transition,
      ...rest
    } = props;
    if (onDragEnd) mockDrag.onDragEnd = onDragEnd;
    return <div ref={ref} {...rest} />;
  });
  return { motion: { div: MotionDiv } };
});

describe("BottomSheet swipe-to-close", () => {
  const onClose = jest.fn();
  const originalWidth = window.innerWidth;

  beforeEach(() => {
    onClose.mockClear();
    mockDrag.onDragEnd = undefined;
    Object.defineProperty(window, "innerWidth", { writable: true, value: 400 });
  });

  afterEach(() => {
    Object.defineProperty(window, "innerWidth", { writable: true, value: originalWidth });
  });

  const dragEnd = (offsetY: number) => {
    render(<BottomSheet onClose={onClose}>Content</BottomSheet>);
    expect(mockDrag.onDragEnd).toBeDefined();
    mockDrag.onDragEnd!({}, { offset: { x: 0, y: offsetY }, velocity: { x: 0, y: 0 }, delta: { x: 0, y: 0 }, point: { x: 0, y: 0 } });
  };

  it("closes after a downward drag over 50px", () => {
    dragEnd(120);
    expect(onClose).toHaveBeenCalledTimes(1);
  });

  it("stays open after a short downward drag", () => {
    dragEnd(30);
    expect(onClose).not.toHaveBeenCalled();
  });

  it("stays open after an upward drag", () => {
    dragEnd(-120);
    expect(onClose).not.toHaveBeenCalled();
  });
});
