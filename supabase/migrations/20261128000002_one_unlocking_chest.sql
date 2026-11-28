-- Solo un cofre desbloqueándose a la vez por jugador.
create unique index chests_one_unlocking on public.chests (user_id) where state = 'unlocking';
