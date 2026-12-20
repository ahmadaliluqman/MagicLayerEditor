# Tech Stack
- **React**: Frontend library for building user interfaces.
- **TypeScript**: Static typing for better developer experience and code quality.
- **Vite**: Fast build tool and development server.
- **Tailwind CSS**: Utility-first CSS framework for styling.
- **shadcn/ui**: Reusable components built with Radix UI and Tailwind CSS.
- **React Router**: Declarative routing for React applications.
- **Lucide React**: Icon library for consistent and beautiful icons.

# Project Rules & Conventions
- **File Structure**: 
  - Source code resides in `src/`.
  - Pages are located in `src/pages/`.
  - Components are located in `src/components/`.
- **Routing**: Define all routes in `src/App.tsx`.
- **Main Page**: The default entry point is `src/pages/Index.tsx`. Always update this page to showcase new components.
- **Styling**: Use Tailwind CSS classes exclusively. Avoid custom CSS files unless absolutely necessary.
- **Components**: 
  - Prioritize using `shadcn/ui` components.
  - Do not modify the prebuilt `shadcn/ui` components in `src/components/ui/`. Instead, create wrapper components or new components in `src/components/` if customization is needed.
- **Icons**: Use `lucide-react` for all iconography.
