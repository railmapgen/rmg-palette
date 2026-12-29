import { screen, waitFor } from '@testing-library/react';
import { userEvent } from '@testing-library/user-event';
import { render } from '../../test-utils';
import PantoneInput from './pantone-input';

const mockCallbacks = {
    onChange: vi.fn(),
};

describe('PantoneInput', () => {
    const user = userEvent.setup();

    afterEach(() => {
        vi.resetAllMocks();
        vi.clearAllTimers();
    });

    it('Can look up pantone colour locally, normalise the code and fire onChange event', async () => {
        render(<PantoneInput value="130 C" {...mockCallbacks} />);

        const input = screen.getByRole('textbox');
        await user.clear(input);
        await user.type(input, '3015-c');
        await waitFor(() => expect(mockCallbacks.onChange).toBeCalledTimes(1), { timeout: 2000 });

        expect(mockCallbacks.onChange).toBeCalledWith('3015 C', '#00629B');
        expect(input).toHaveValue('3015 C');
    });

    it('Reset input field if pantone colour is not found', async () => {
        render(<PantoneInput value="130 C" {...mockCallbacks} />);

        const input = screen.getByRole('textbox');
        await user.clear(input);
        await user.type(input, '0000 C');
        await waitFor(() => expect(input).toHaveValue('130 C'), { timeout: 2000 });

        expect(mockCallbacks.onChange).toBeCalledTimes(0);
    });
});
