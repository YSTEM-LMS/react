import React from "react";
import { render, screen } from "@testing-library/react";
import { MemoryRouter } from "react-router-dom";
import AuthLayout from "./AuthLayout";
import Login from "../login/Login";

test("AuthLayout side links use Button styles, wrap, and are not .btn-yellow", () => {
  render(
    <MemoryRouter>
      <AuthLayout panelTitle="Sign up">
        <div />
      </AuthLayout>
    </MemoryRouter>
  );
  const link = screen.getByRole("link", { name: "Benefit of Computer Science" });
  expect(link).toHaveClass("bg-accent", "whitespace-normal", "h-auto");
  expect(link).not.toHaveClass("btn-yellow");
});

test("Login submit button is a Button with a visible focus ring", () => {
  render(<Login />);
  const btn = screen.getByRole("button", { name: "Login Button" });
  expect(btn).toHaveClass("bg-primary", "focus-visible:ring-dark");
  expect(btn).not.toHaveClass("btn-green");
  expect(btn).not.toHaveAttribute("aria-busy", "true");
});
