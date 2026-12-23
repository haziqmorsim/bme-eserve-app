<script lang="ts">
    const year = new Date().getFullYear();
</script>

<footer class="footer">
    <a href="/app/policy" class="link">Privacy Policy</a>&nbsp;|&nbsp;<a href="/app/faq" class="link">FAQ</a>
    <p>© {year} Boilermech Sdn Bhd. All rights reserved.</p>
</footer>

<style>
    .footer {
        background-color: var(--bme-surface);
        border-top: 1px solid var(--bme-border);
        margin: 0 10px;
        padding: 18px 24px;
        text-align: center;
    }

    .footer p {
        margin: 0;
        font-size: 13px;
        color: var(--bme-muted);
    }

    .link {
        display: inline-block;
        margin-bottom: 8px;
        font-size: 13px;
        font-weight: 600;
        color: var(--bme-dark-blue);
        text-decoration: none;
    }

    .link:hover {
        text-decoration: underline;
    }

    @media (max-width: 768px) {
        .footer {
            margin: 0 12px;
            padding: 8px 16px 14px;
        }

        .link {
            margin-bottom: 0;
            padding: 11px 8px;
        }
    }
</style>