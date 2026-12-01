<template>
<div class="navbar">
    <hamburger :is-active="sidebar.opened" class="hamburger-container" @toggleClick="toggleSideBar" />

    <breadcrumb class="breadcrumb-container" />

    <div class="right-menu">
        <global-stat-scope-bar />
        <batch-task-indicator />
        <el-dropdown class="avatar-container" trigger="click">
            <div class="avatar-wrapper">
                <div class="user-meta">
                    <div class="user-meta-line">
                        {{ company_name }}
                    </div>
                    <div class="user-meta-line user-meta-line-right">
                        {{ name }}
                    </div>
                </div>
                <img :src="avatar+'?imageView2/1/w/80/h/80'" class="user-avatar">
                <i class="el-icon-caret-bottom" />
            </div>
            <el-dropdown-menu slot="dropdown" class="user-dropdown">
                <router-link to="/">
                    <el-dropdown-item>
                        主页
                    </el-dropdown-item>
                </router-link>
                <el-dropdown-item @click.native="openContactDialog">
                    <span class="contact-text">联系方式：{{ company_contact || '点击设置' }}</span>
                </el-dropdown-item>
                <el-dropdown-item @click.native="openCompanyDialog">
                    <i class="el-icon-refresh" /> 切换公司
                </el-dropdown-item>
                <el-dropdown-item divided @click.native="logout">
                    <span style="display:block; color:red;">退出登录</span>
                </el-dropdown-item>
            </el-dropdown-menu>
        </el-dropdown>
        <el-dialog
            title="切换公司"
            :visible.sync="company_dialog_visible"
            width="560px"
            append-to-body
            :close-on-click-modal="false"
        >
            <div class="company-dialog-body">
                <div class="company-dialog-tip">切换后将刷新页面，并按目标公司的权限重新加载。</div>
                <div class="company-field-label">当前公司</div>
                <select-search
                    :key="'switch-' + company_list_version"
                    v-model="selected_company_id"
                    filterable
                    body_key="companies"
                    get_url="/global/get_permitted_companies"
                    item_label="name"
                    item_value="id"
                    :permission_array="[]"
                    @on-change="switchCompany"
                />
                <el-divider content-position="left">维护所属公司</el-divider>
                <div class="company-add-row">
                    <select-search
                        v-model="company_to_add"
                        filterable
                        body_key="all_company"
                        get_url="/global/company_get_all"
                        item_label="name"
                        item_value="id"
                        :permission_array="[]"
                    />
                    <el-button
                        type="primary"
                        :disabled="!company_to_add"
                        :loading="company_saving"
                        @click="addPermittedCompany"
                    >添加</el-button>
                </div>
                <page-content
                    :key="'manage-' + company_list_version"
                    ref="permitted_company_list"
                    req_url="/global/get_permitted_companies"
                    body_key="companies"
                    :req_body="permitted_req_body"
                    :enable="true"
                >
                    <template slot-scope="slotProps">
                        <div class="company-tag-list">
                            <el-tag
                                v-for="item in slotProps.content"
                                :key="item.id"
                                class="company-tag"
                                :type="item.id === current_company_id ? 'success' : ''"
                                :closable="item.id !== current_company_id"
                                @close="removePermittedCompany(item)"
                            >
                                {{ item.name }}{{ item.id === current_company_id ? '（当前）' : '' }}
                            </el-tag>
                        </div>
                    </template>
                </page-content>
            </div>
        </el-dialog>
        <el-dialog
            title="设置联系方式"
            :visible.sync="contact_dialog_visible"
            width="420px"
            :modal="false"
            append-to-body
        >
            <el-input v-model="contact_input" maxlength="2048" placeholder="请输入当前公司联系方式" clearable />
            <span slot="footer" class="dialog-footer">
                <el-button @click="contact_dialog_visible = false">取 消</el-button>
                <el-button type="primary" :loading="contact_saving" @click="saveCompanyContact">保 存</el-button>
            </span>
        </el-dialog>

    </div>
</div>
</template>

<script>
import {
    mapGetters
} from 'vuex'
import Breadcrumb from '@/components/Breadcrumb'
import Hamburger from '@/components/Hamburger'
import GlobalStatScopeBar from '@/components/GlobalStatScopeBar.vue'
import BatchTaskIndicator from '@/components/BatchTaskIndicator.vue'
import SelectSearch from '@/components/SelectSearch.vue'
import PageContent from '@/components/PageContent.vue'

export default {
    components: {
        Breadcrumb,
        Hamburger,
        'global-stat-scope-bar': GlobalStatScopeBar,
        'batch-task-indicator': BatchTaskIndicator,
        'select-search': SelectSearch,
        'page-content': PageContent
    },
    data() {
        return {
            company_contact: '',
            contact_dialog_visible: false,
            contact_input: '',
            contact_saving: false,
            company_dialog_visible: false,
            company_list_version: 0,
            current_company_id: 0,
            selected_company_id: '',
            company_to_add: '',
            company_saving: false,
            permitted_req_body: {}
        }
    },
    computed: {
        ...mapGetters([
            'sidebar',
            'avatar',
            'name',
            'company_name'
        ])
    },
    mounted() {
        this.loadCompanyContact()
    },
    methods: {
        toggleSideBar() {
            this.$store.dispatch('app/toggleSideBar')
        },
        async loadCompanyContact() {
            try {
                const ret = await this.$send_req('/rbac/get_company_contact', {}, true)
                this.company_contact = ret.contact || ''
            } catch (error) {
                this.company_contact = ''
            }
        },
        openContactDialog() {
            this.contact_input = this.company_contact
            this.contact_dialog_visible = true
        },
        async saveCompanyContact() {
            this.contact_saving = true
            try {
                await this.$send_req('/rbac/set_company_contact', {
                    contact: this.contact_input || ''
                }, true)
                this.company_contact = (this.contact_input || '').trim()
                this.contact_dialog_visible = false
                this.$message.success('联系方式已更新')
            } finally {
                this.contact_saving = false
            }
        },
        async openCompanyDialog() {
            const selfInfo = await this.$send_req('/global/self_info', {}, true)
            this.current_company_id = selfInfo.company_id
            this.selected_company_id = selfInfo.company_id
            this.company_to_add = ''
            this.company_list_version += 1
            this.company_dialog_visible = true
        },
        async switchCompany(company) {
            if (!company || !company.id || company.id === this.current_company_id) {
                return
            }
            await this.$send_req('/global/switch_company', { id: company.id })
            this.company_dialog_visible = false
            window.location.reload()
        },
        async addPermittedCompany() {
            if (!this.company_to_add) {
                return
            }
            this.company_saving = true
            try {
                await this.$send_req('/global/add_permitted_company', { id: this.company_to_add })
                this.company_to_add = ''
                this.company_list_version += 1
                this.$message.success('所属公司已添加')
            } finally {
                this.company_saving = false
            }
        },
        async removePermittedCompany(company) {
            if (!company || company.id === this.current_company_id) {
                return
            }
            await this.$confirm(`确认将“${company.name}”从所属公司中移除？`, '提示', {
                type: 'warning'
            })
            await this.$send_req('/global/remove_permitted_company', { id: company.id })
            this.company_list_version += 1
            this.$message.success('所属公司已移除')
        },
        async logout() {
            await this.$store.dispatch('user/logout')
            this.$router.push(`/login?redirect=${this.$route.fullPath}`)
        }
    }
}
</script>

<style lang="scss" scoped>
.navbar {
    height: 50px;
    overflow: hidden;
    position: relative;
    background: #fff;
    box-shadow: 0 1px 4px rgba(0, 21, 41, .08);

    .hamburger-container {
        line-height: 46px;
        height: 100%;
        float: left;
        cursor: pointer;
        transition: background .3s;
        -webkit-tap-highlight-color: transparent;

        &:hover {
            background: rgba(0, 0, 0, .025)
        }
    }

    .breadcrumb-container {
        float: left;
    }

    .right-menu {
        float: right;
        display: flex;
        align-items: center;
        height: 100%;
        line-height: 50px;

        &:focus {
            outline: none;
        }

        .right-menu-item {
            display: inline-block;
            padding: 0 8px;
            height: 100%;
            font-size: 18px;
            color: #5a5e66;
            vertical-align: text-bottom;

            &.hover-effect {
                cursor: pointer;
                transition: background .3s;

                &:hover {
                    background: rgba(0, 0, 0, .025)
                }
            }
        }

        .avatar-container {
            margin-right: 30px;
            line-height: normal;

            .contact-text {
                display: block;
                max-width: 260px;
                white-space: normal;
                line-height: 20px;
                color: #303133;
            }

            .avatar-wrapper {
                margin-top: 0;
                position: relative;
                display: flex;
                align-items: center;

                .user-meta {
                    height: 100%;
                    line-height: 25px;
                    display: inline-flex;
                    flex-direction: column;
                    justify-content: center;
                    min-width: 0;
                    margin-right: 8px;
                }

                .user-meta-line {
                    white-space: nowrap;
                }

                .user-meta-line-right {
                    text-align: right;
                }

                .user-avatar {
                    cursor: pointer;
                    width: 40px;
                    height: 40px;
                    border-radius: 10px;
                }

                .el-icon-caret-bottom {
                    cursor: pointer;
                    position: absolute;
                    right: -20px;
                    top: 25px;
                    font-size: 12px;
                }
            }
        }
    }
}

.company-dialog-tip {
    margin-bottom: 20px;
    color: #909399;
    font-size: 13px;
}

.company-field-label {
    margin-bottom: 8px;
    color: #606266;
    font-size: 14px;
}

.company-add-row {
    display: flex;
    align-items: center;
    gap: 12px;
    margin-bottom: 20px;

    > :first-child {
        flex: 1;
        min-width: 0;
    }

    .el-button {
        flex-shrink: 0;
    }
}

.company-tag-list {
    min-height: 44px;
    margin-bottom: 12px;
}

.company-tag {
    max-width: 100%;
    margin: 0 8px 8px 0;
    overflow: hidden;
    text-overflow: ellipsis;
    vertical-align: top;
}
</style>
