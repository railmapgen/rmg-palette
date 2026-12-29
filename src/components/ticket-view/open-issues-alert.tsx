import { Alert, Anchor, List, Text } from '@mantine/core';
import rmgRuntime from '@railmapgen/rmg-runtime';
import { formatDistanceToNow } from 'date-fns';
import { es } from 'date-fns/locale/es';
import { fr } from 'date-fns/locale/fr';
import { ja } from 'date-fns/locale/ja';
import { ko } from 'date-fns/locale/ko';
import { ru } from 'date-fns/locale/ru';
import { zhCN } from 'date-fns/locale/zh-CN';
import { zhHK } from 'date-fns/locale/zh-HK';
import { useEffect, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { MdOutlineWarning } from 'react-icons/md';
import { useRootSelector } from '../../redux';
import { ticketSelectors } from '../../redux/ticket/ticket-slice';
import { type GitHubIssue, OPEN_ISSUES_CACHE } from '../../service/github-api-service';
import classes from './open-issues-alert.module.css';

const getLocale = () => {
    switch (rmgRuntime.getLanguage()) {
        case 'zh-Hans':
            return zhCN;
        case 'zh-Hant':
            return zhHK;
        case 'ja':
            return ja;
        case 'ko':
            return ko;
        case 'fr':
            return fr;
        case 'es':
            return es;
        case 'ru':
            return ru;
        default:
            return undefined;
    }
};

export default function OpenIssuesAlert() {
    const { t } = useTranslation();

    const ticket = useRootSelector(state => state.ticket);
    const [issues, setIssues] = useState<GitHubIssue[]>([]);

    useEffect(() => {
        OPEN_ISSUES_CACHE().then(setIssues);
    }, []);

    const cityEntry = ticketSelectors.getCityEntry(ticket);
    const openIssues = issues.filter(issue => issue.title.endsWith(`New palettes of ${cityEntry.name.en}`));

    if (ticket.city === 'new' || !openIssues.length) {
        return null;
    }

    return (
        <Alert
            color="orange"
            className={classes.alert}
            title={`${t('Uploaded palettes pending review')}: ${openIssues.length}`}
            icon={<MdOutlineWarning />}
        >
            <List classNames={{ itemWrapper: classes['item-wrapper'], itemLabel: classes['item-label'] }} withPadding>
                {openIssues.map(issue => (
                    <List.Item key={issue.number}>
                        <Anchor href={issue.html_url} target="_blank">
                            #{issue.number}
                        </Anchor>
                        <Text component="span" className={classes.created}>
                            {formatDistanceToNow(issue.created_at, { addSuffix: true, locale: getLocale() })}
                        </Text>
                    </List.Item>
                ))}
            </List>
            <Text>
                {t('You can now earn points for redeeming subscriptions by reviewing palettes uploaded by others.')}{' '}
                {t('Find more details in')}{' '}
                <Anchor href="https://github.com/railmapgen/rmg-palette/wiki/Review-Guidelines" target="_blank">
                    {t('Review guidelines')}
                </Anchor>
            </Text>
        </Alert>
    );
}
