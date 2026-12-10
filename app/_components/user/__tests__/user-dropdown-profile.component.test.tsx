import { fireEvent, render, screen } from '@testing-library/react'
import { describe, expect, it, vi } from 'vitest'
import { UserDropdownProfile } from '../user-dropdown-profile'

vi.mock('next/navigation', () => ({
  useRouter: () => ({ push: vi.fn() }),
}))

vi.mock('@/src/lib/auth-client', () => ({
  authClient: { signOut: vi.fn() },
}))

vi.mock('@/src/hooks/use-user', () => ({
  useUser: () => ({
    data: {
      name: 'Usuário Teste',
      email: 'teste@example.com',
      image: '',
      coverImage: '',
    },
  }),
}))

function openMenu() {
  render(<UserDropdownProfile />)
  fireEvent.click(screen.getByRole('button', { name: 'Menu do perfil' }))
}

describe('<UserDropdownProfile />', () => {
  it('should render the name and e-mail in light text over the cover', () => {
    openMenu()

    const name = screen.getByRole('heading', {
      level: 4,
      name: 'Usuário Teste',
    })
    expect(name.classList.contains('text-white')).toBe(true)
    expect(name.classList.contains('text-primary')).toBe(false)

    const email = screen.getByText('teste@example.com')
    expect(email.classList.contains('text-white/80')).toBe(true)
    expect(email.classList.contains('text-primary')).toBe(false)
    expect(email.classList.contains('text-muted-foreground')).toBe(false)
  })

  it('should keep the menu actions unchanged', () => {
    openMenu()

    for (const action of ['Configurações', 'Preferências', 'Sair']) {
      const item = screen.getByRole('menuitem', { name: new RegExp(action) })
      expect(item.classList.contains('text-white')).toBe(false)
    }
  })
})
