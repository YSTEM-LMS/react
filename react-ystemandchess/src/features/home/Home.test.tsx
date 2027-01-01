import React, { act } from "react";
import { render, screen, fireEvent } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { MemoryRouter } from "react-router";
import Home from "./Home";

// mock navigation function
const mockedNavigate = jest.fn();
jest.mock("react-router", () => ({
  ...jest.requireActual("react-router"),
  useNavigate: () => mockedNavigate,
}));

// check if the heading is rendered
it("renders the heading", () => {
  render(
    <MemoryRouter>
      <Home />
    </MemoryRouter>
  );
  expect(screen.getByText(/Helping your child develop/i)).toBeInTheDocument();
});

// check if join & subscribe subsections are rendered
it("renders join & subscribe", () => {
  render(
    <MemoryRouter>
      <Home />
    </MemoryRouter>
  );
  expect(
    screen.getByText(/Everyone is included. Everyone is welcome./i)
  ).toBeInTheDocument();
  expect(screen.getByText(/Start now and sign up later!/i)).toBeInTheDocument();
});

// checks correct navigation
it("navigates to the play page when Get Started is clicked", () => {
    render(
        <MemoryRouter>
            <Home/>
        </MemoryRouter>
    );
    // click on get started button
    fireEvent.click(screen.getByText("Get Started!"));
    // check if the page goes to /play
    expect(mockedNavigate).toHaveBeenCalledWith("./play");
});

// check if books are being rendered
it("renders both book titles", () => {
  render(
    <MemoryRouter>
      <Home />
    </MemoryRouter>
  );
  expect(screen.getByText(/Books by Devin Nakano/i)).toBeInTheDocument();
  expect(
    screen.getByText(/How to Start a Tech-Based Nonprofit/i)
  ).toBeInTheDocument();
  expect(screen.getByText(/The Zero Dollar Workforce/i)).toBeInTheDocument();
});
// the call-to-action buttons use the shared Button component, so they keep a
// visible focus ring and never rely on the old .btn-primary class
it("renders call-to-action buttons with the shared Button styles", () => {
  render(
    <MemoryRouter>
      <Home />
    </MemoryRouter>
  );
  const ctas = [
    screen.getByRole("button", { name: /donate to y stem and chess/i }),
    screen.getByRole("button", { name: /join now for free/i }),
    screen.getByRole("button", { name: /join now premium/i }),
    screen.getByRole("button", { name: /get started/i }),
  ];
  ctas.forEach((button) => {
    expect(button).toHaveClass("bg-dark", "focus-visible:ring-2");
    expect(button).not.toHaveClass("btn-primary");
    expect(button).toHaveAttribute("type", "button");
  });
});
