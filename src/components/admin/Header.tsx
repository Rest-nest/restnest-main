import React, { startTransition, useDeferredValue } from 'react';
import { Menu, Search, User, FileText, Building, MapPin, LogOut } from 'lucide-react';
import { Button } from '@/components/ui/button';
import { Avatar, AvatarFallback } from '@/components/ui/avatar';
import { Input } from '@/components/ui/input';
import { supabase, getLocationDetails } from '@/lib/supabase';
import {
  getAdminUser,
  onAdminAuthChange,
  signOutAdmin,
  type AdminSessionUser,
} from '@/lib/admin-auth';
import {
  fetchAdminBlogPosts,
  fetchAdminExperiences,
  fetchAdminProperties,
  restnestAdminEnabled,
} from '@/lib/restnest-admin';
import { useToast } from '@/hooks/use-toast';

interface HeaderProps {
  setSidebarOpen: (open: boolean) => void;
  setActiveSection?: (section: string) => void;
}

interface SearchResult {
  type: 'property' | 'blog' | 'experience';
  id: string;
  title: string;
  section: 'properties' | 'blog' | 'experiences';
}

export function Header({ setSidebarOpen, setActiveSection }: HeaderProps) {
  const [user, setUser] = React.useState<AdminSessionUser | null>(null);
  const [searchQuery, setSearchQuery] = React.useState('');
  const [showResults, setShowResults] = React.useState(false);
  const [searchResults, setSearchResults] = React.useState<SearchResult[]>([]);
  const [searchLoading, setSearchLoading] = React.useState(false);
  const { toast } = useToast();
  const deferredSearchQuery = useDeferredValue(searchQuery.trim());

  React.useEffect(() => {
    let active = true;
    getAdminUser()
      .then((nextUser) => {
        if (active) setUser(nextUser);
      })
      .catch(() => {
        if (active) setUser(null);
      });

    const unsubscribe = onAdminAuthChange((nextUser) => {
      if (active) setUser(nextUser);
    });

    return () => {
      active = false;
      unsubscribe();
    };
  }, []);

  React.useEffect(() => {
    if (deferredSearchQuery.length < 2) {
      setSearchResults([]);
      setSearchLoading(false);
      return;
    }

    let isActive = true;

    const timeoutId = window.setTimeout(async () => {
      try {
        setSearchLoading(true);

        let properties: Array<Record<string, any>> = [];
        let blogPosts: Array<Record<string, any>> = [];
        let experiences: Array<Record<string, any>> = [];

        if (restnestAdminEnabled()) {
          [properties, blogPosts, experiences] = await Promise.all([
            fetchAdminProperties(),
            fetchAdminBlogPosts(),
            fetchAdminExperiences(),
          ]);
        } else {
          const [propertiesResult, blogPostsResult, experiencesResult] = await Promise.all([
            supabase.from('properties').select('id, title, location'),
            supabase.from('blog_posts').select('id, title, excerpt'),
            supabase.from('experiences').select('id, title, location'),
          ]);

          const firstError =
            propertiesResult.error ||
            blogPostsResult.error ||
            experiencesResult.error;

          if (firstError) {
            throw firstError;
          }

          properties = propertiesResult.data ?? [];
          blogPosts = blogPostsResult.data ?? [];
          experiences = experiencesResult.data ?? [];
        }

        if (!isActive) {
          return;
        }

        const query = deferredSearchQuery.toLowerCase();
        const results: SearchResult[] = [];

        properties.forEach((property) => {
          const locationName = getLocationDetails(property.location).name;
          if (
            property.title.toLowerCase().includes(query) ||
            locationName.toLowerCase().includes(query)
          ) {
            results.push({
              type: 'property',
              id: property.id,
              title: property.title,
              section: 'properties',
            });
          }
        });

        blogPosts.forEach((post) => {
          if (
            post.title.toLowerCase().includes(query) ||
            post.excerpt?.toLowerCase().includes(query)
          ) {
            results.push({
              type: 'blog',
              id: post.id,
              title: post.title,
              section: 'blog',
            });
          }
        });

        experiences.forEach((experience) => {
          if (
            experience.title.toLowerCase().includes(query) ||
            experience.location?.toLowerCase().includes(query)
          ) {
            results.push({
              type: 'experience',
              id: experience.id,
              title: experience.title,
              section: 'experiences',
            });
          }
        });

        startTransition(() => {
          setSearchResults(results.slice(0, 8));
        });
      } catch {
        if (isActive) {
          setSearchResults([]);
        }
      } finally {
        if (isActive) {
          setSearchLoading(false);
        }
      }
    }, 180);

    return () => {
      isActive = false;
      window.clearTimeout(timeoutId);
    };
  }, [deferredSearchQuery]);

  const handleResultClick = (section: string) => {
    setActiveSection?.(section);
    setSearchQuery('');
    setShowResults(false);
  };

  const handleLogout = async () => {
    try {
      await signOutAdmin();
      toast({
        title: 'Logged out successfully',
        description: 'You have been logged out of your account.',
      });
    } catch {
      toast({
        title: 'Error',
        description: 'Failed to log out. Please try again.',
        variant: 'destructive',
      });
    }
  };

  return (
    <header className="dashboard-header">
      <div className="flex h-16 items-center justify-between px-4 sm:px-6">
        <div className="flex items-center space-x-4">
          <Button
            variant="ghost"
            size="icon"
            className="text-gray-600 hover:text-gray-900 lg:hidden"
            onClick={() => setSidebarOpen(true)}
          >
            <Menu className="h-6 w-6" />
          </Button>

          <div className="relative hidden w-[min(32rem,50vw)] md:flex">
            <Search className="pointer-events-none absolute left-3 top-1/2 z-10 h-4 w-4 -translate-y-1/2 text-gray-400" />
            <Input
              placeholder="Search properties, posts, experiences..."
              className="border-gray-200 bg-gray-50 pl-10 focus:bg-white"
              value={searchQuery}
              onChange={(event) => {
                const nextQuery = event.target.value;
                setSearchQuery(nextQuery);
                setShowResults(nextQuery.trim().length >= 2);
              }}
              onFocus={() => setShowResults(searchQuery.trim().length >= 2)}
              onBlur={() => window.setTimeout(() => setShowResults(false), 200)}
            />

            {showResults && searchResults.length > 0 && (
              <div className="absolute left-0 right-0 top-full z-50 mt-2 max-h-96 overflow-y-auto rounded-lg border border-gray-200 bg-white shadow-lg">
                {searchResults.map((result) => {
                  const Icon = result.type === 'property' ? Building : result.type === 'blog' ? FileText : MapPin;
                  return (
                    <button
                      key={`${result.type}-${result.id}`}
                      onClick={() => handleResultClick(result.section)}
                      className="flex w-full items-center gap-3 border-b px-4 py-3 text-left transition-colors last:border-b-0 hover:bg-gray-50"
                    >
                      <div className="flex h-8 w-8 flex-shrink-0 items-center justify-center rounded-lg bg-gray-100">
                        <Icon className="h-4 w-4 text-gray-600" />
                      </div>
                      <div className="min-w-0 flex-1">
                        <div className="truncate font-medium text-gray-900">{result.title}</div>
                        <div className="text-xs capitalize text-gray-500">{result.type}</div>
                      </div>
                    </button>
                  );
                })}
              </div>
            )}

            {showResults && searchLoading && (
              <div className="absolute left-0 right-0 top-full z-50 mt-2 rounded-lg border border-gray-200 bg-white p-4 text-center text-sm text-gray-500 shadow-lg">
                Searching...
              </div>
            )}

            {showResults && !searchLoading && searchQuery.trim().length >= 2 && searchResults.length === 0 && (
              <div className="absolute left-0 right-0 top-full z-50 mt-2 rounded-lg border border-gray-200 bg-white p-4 text-center text-sm text-gray-500 shadow-lg">
                No results found for "{searchQuery}"
              </div>
            )}
          </div>
        </div>

        <div className="flex items-center space-x-4">
          <div className="flex items-center space-x-3">
            <Avatar className="h-8 w-8">
              <AvatarFallback className="bg-gray-100 text-gray-600">
                <User className="h-4 w-4" />
              </AvatarFallback>
            </Avatar>
            <div className="hidden md:block">
              <div className="text-sm font-medium text-gray-900">
                {user?.email?.split('@')[0] || 'Admin User'}
              </div>
              <div className="text-xs text-gray-500">{user?.email || 'admin@restnest.ca'}</div>
            </div>
          </div>
          <Button
            variant="ghost"
            size="sm"
            onClick={handleLogout}
            className="text-gray-600 hover:bg-gray-100 hover:text-gray-900"
          >
            <LogOut className="mr-2 h-4 w-4" />
            <span className="hidden md:inline">Logout</span>
          </Button>
        </div>
      </div>
    </header>
  );
}
