import { LoadingOverlay } from '@mantine/core';
import { RMPage, RMPageBody } from '@railmapgen/mantine-components';
import { useTranslation } from 'react-i18next';
import { useRootSelector } from '../../redux';
import CityList from './city-list';
import PageHeader from './page-header';

export default function PaletteView() {
    const { t } = useTranslation();
    const { isDataLoading, selectedCountry } = useRootSelector(state => state.app);

    return (
        <RMPage>
            <LoadingOverlay visible={isDataLoading} />
            <PageHeader />
            <RMPageBody>
                <LoadingOverlay
                    visible={!selectedCountry}
                    loaderProps={{ children: t('Select a country or region to begin.') }}
                />
                <CityList />
            </RMPageBody>
        </RMPage>
    );
}
