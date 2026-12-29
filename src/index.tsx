import rmgRuntime, { logger } from '@railmapgen/rmg-runtime';
import { StrictMode } from 'react';
import { createRoot, type Root } from 'react-dom/client';
import { I18nextProvider } from 'react-i18next';
import { Provider } from 'react-redux';
import AppRoot from './components/app-root';
import i18n from './i18n/config';
import store from './redux';
import './index.css';
import { getCityList, getCountryList } from '@railmapgen/rmg-palette-resources';
import { setCityList, setCountryList, setIsDataLoading } from './redux/app/app-slice';
import { initPickerState, initStore } from './redux/init';
import { Events } from './util/constants';

let root: Root;

const renderApp = () => {
    root = createRoot(document.getElementById('root') as HTMLDivElement);
    root.render(
        <StrictMode>
            <Provider store={store}>
                <I18nextProvider i18n={i18n}>
                    <AppRoot />
                </I18nextProvider>
            </Provider>
        </StrictMode>
    );
};

rmgRuntime
    .ready()
    .then(() => initStore(store))
    .then(() => {
        renderApp();
        rmgRuntime.injectUITools();
        rmgRuntime.event(Events.APP_LOAD, { isStandaloneWindow: rmgRuntime.isStandaloneWindow() });
    })
    .then(async () => {
        // load cityList and countryList
        const [cityListResult, countryListResult] = await Promise.allSettled([getCityList(), getCountryList()]);
        if (cityListResult.status === 'fulfilled') {
            store.dispatch(setCityList(cityListResult.value));
        } else {
            logger.error('Unable to load city list', cityListResult.reason);
        }
        if (countryListResult.status === 'fulfilled') {
            store.dispatch(setCountryList(countryListResult.value));
        } else {
            logger.error('Unable to load country list', countryListResult.reason);
        }
        store.dispatch(setIsDataLoading(false));

        await initPickerState(store);
    });

declare global {
    interface Window {
        EyeDropper: any;
    }
}
